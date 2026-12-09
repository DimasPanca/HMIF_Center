/**
 * Gate Dhana agent (ADR-080), dijalankan dengan penyedia palsu deterministik:
 *
 *   DHANA_PENYEDIA=palsu npm run uji -- npm run test:e2e -- dhana-agent
 *
 * 1. Minta form → kartu pertanyaan → jawab → kartu draf.
 * 2. Batal → tidak ada form baru.
 * 3. Konfirmasi → form DRAF "Pendaftaran Studi Banding" berisi 3 pertanyaan; baris audit_log-nya
 *    ber-user agent "… (via Dhana)".
 * 4. Minta "draf rab" → ditolak sebagai fitur sensitif, tanpa kartu draf.
 *
 * Akun Sekum (desktop) dan Wakil (mobile) dipakai karena form organisasi (tanpa acara) hanya boleh
 * dibuat pimpinan (ADR-038); dua akun berbeda supaya dua proyek yang berjalan paralel tidak saling
 * mengganggu hitungan form.
 */

import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { AKUN, PASSWORD_UJI } from './fixtures/akun';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const JUDUL = 'Pendaftaran Studi Banding';

function bacaKoneksi(): string {
  const env: Record<string, string> = {};
  const berkas = path.resolve('.env.local');
  if (fs.existsSync(berkas)) {
    for (const b of fs.readFileSync(berkas, 'utf8').split(/\r?\n/)) {
      const i = b.indexOf('=');
      if (i > 0 && !b.trimStart().startsWith('#')) env[b.slice(0, i).trim()] = b.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? env.DIRECT_URL ?? env.DATABASE_URL;
  if (!url) throw new Error('Gate Dhana agent butuh DIRECT_URL/DATABASE_URL.');
  return url;
}

let sql: ReturnType<typeof postgres>;
let userId = '';
let page: Page;
const dibuat: string[] = [];

async function jumlahForm(): Promise<number> {
  const [r] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM form WHERE judul = ${JUDUL} AND dibuat_oleh = ${userId}::uuid`;
  return r!.n;
}

async function tanya(teks: string) {
  await page.getByTestId('dhana-input').fill(teks);
  await page.getByTestId('dhana-kirim').click();
}

test.beforeAll(async ({ browser }) => {
  test.skip(process.env.DHANA_PENYEDIA !== 'palsu', 'Gate ini butuh DHANA_PENYEDIA=palsu (penyedia AI palsu).');
  // Kompilasi pertama /login di dev server bisa melewati batas hook bawaan 30 detik.
  test.setTimeout(180_000);
  const akun = test.info().project.name === 'mobile' ? AKUN.wakil : AKUN.sekum;
  sql = postgres(bacaKoneksi(), { ssl: 'require', max: 1, onnotice: () => {} });
  const [u] = await sql<{ id: string }[]>`SELECT id::text FROM app_user WHERE email = ${akun.email}`;
  userId = u!.id;
  page = await (await browser.newContext()).newPage();
  await page.goto('/login', { waitUntil: 'load' });
  await page.getByLabel(/email/i).fill(akun.email);
  await page.getByLabel(/password|kata sandi/i).fill(PASSWORD_UJI);
  await page.getByRole('button', { name: /masuk|login/i }).click();
  await page.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 60_000 });
});

test.afterAll(async () => {
  if (!sql) return;
  if (dibuat.length) await sql`DELETE FROM form WHERE id = ANY(${dibuat}::uuid[])`;
  await sql.end();
});

test('kartu pertanyaan → draf; batal tidak membuat apa pun', async ({ isMobile }) => {
  await page.getByTestId(isMobile ? 'dhana-buka-hp' : 'dhana-buka').click();
  await expect(page.getByTestId('dhana-panel')).toBeVisible();
  const sebelum = await jumlahForm();

  await tanya('bikin form pendaftaran studi banding');
  const kartu = page.getByTestId('dhana-kartu-tanya');
  await expect(kartu).toBeVisible({ timeout: 60_000 });
  await kartu.getByTestId('dhana-tanya-tujuan').getByRole('textbox').fill('Universitas Indonesia');
  await kartu.getByTestId('dhana-tanya-kuota').getByText('Tidak', { exact: true }).click();
  await kartu.getByTestId('dhana-tanya-kirim').click();

  const draf = page.getByTestId('dhana-kartu-draf');
  await expect(draf).toBeVisible({ timeout: 60_000 });
  await expect(draf.getByTestId('dhana-draf-medan-judul')).toHaveValue(JUDUL);
  await expect(draf.getByTestId('dhana-draf-pertanyaan')).toHaveCount(3);

  await draf.getByTestId('dhana-draf-batal').click();
  await expect(draf).toContainText('Tidak ada yang dibuat');
  await expect(draf.getByTestId('dhana-draf-konfirmasi')).toHaveCount(0);
  expect(await jumlahForm()).toBe(sebelum);
});

test('konfirmasi → form DRAF lewat API dengan jejak audit "via Dhana"', async () => {
  const sebelum = await jumlahForm();
  await tanya('Jawaban: tujuan = UI, kuota = Tidak');
  const draf = page.getByTestId('dhana-kartu-draf').last();
  await expect(draf).toBeVisible({ timeout: 60_000 });
  await draf.getByTestId('dhana-draf-konfirmasi').click();
  await expect(draf.getByTestId('dhana-draf-hasil')).toBeVisible({ timeout: 60_000 });

  expect(await jumlahForm()).toBe(sebelum + 1);
  const [f] = await sql<{ id: string; status: string }[]>`
    SELECT id::text, status FROM form WHERE judul = ${JUDUL} AND dibuat_oleh = ${userId}::uuid ORDER BY created_at DESC LIMIT 1`;
  dibuat.push(f!.id);
  expect(f!.status).toBe('DRAF');
  const [q] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM form_pertanyaan WHERE form_id = ${f!.id}::uuid AND diarsipkan_at IS NULL`;
  expect(q!.n).toBe(3);
  const [a] = await sql<{ user_agent: string }[]>`
    SELECT user_agent FROM audit_log WHERE entitas = 'form' AND entitas_id = ${f!.id} ORDER BY id DESC LIMIT 1`;
  expect(a!.user_agent.endsWith(' (via Dhana)')).toBe(true);
  await expect(draf.getByRole('link', { name: /buka/i })).toHaveAttribute('href', `/form/${f!.id}`);
});

test('fitur sensitif (RAB) ditolak tanpa kartu draf', async () => {
  const jumlahDraf = await page.getByTestId('dhana-kartu-draf').count();
  await tanya('buat draf rab acara');
  const terakhir = page.locator('[data-testid="dhana-pesan"][data-peran="dhana"]').last();
  await expect(terakhir).toContainText('fitur sensitif', { timeout: 60_000 });
  await expect(page.getByTestId('dhana-kartu-draf')).toHaveCount(jumlahDraf);
});
