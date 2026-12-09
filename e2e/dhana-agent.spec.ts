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
  sql = postgres(bacaKoneksi(), { ssl: 'require', max: 1, idle_timeout: 20, onnotice: () => {} });
  const [u] = await sql<{ id: string }[]>`SELECT id::text FROM app_user WHERE email = ${akun.email}`;
  userId = u!.id;
  page = await (await browser.newContext()).newPage();
  await page.goto('/login', { waitUntil: 'load' });
  await page.getByLabel(/email/i).fill(akun.email);
  await page.getByLabel(/password|kata sandi/i).fill(PASSWORD_UJI);
  await page.getByRole('button', { name: /masuk|login/i }).click();
  await page.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 60_000 });
  // Pemanasan: kompilasi dingin route Dhana di server dev bisa melewati batas tunggu tes pertama.
  await page.request.post('/api/dhana', { data: { pesan: [{ peran: 'pengguna', teks: 'halo' }] }, timeout: 120_000 });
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

/**
 * Empat aksi Task 6 dengan akun Kadept (punya departemen). Hanya desktop: satu akun dipakai,
 * jadi proyek mobile dilewati supaya tidak bertabrakan. Rujukan departemen/chart dipilih sendiri
 * di kartu, sama seperti pengguna sungguhan.
 */
test.describe('aksi proker, kanban, kendala, gantt (Kadept)', () => {
  let kp: Page;
  let kadeptId = '';
  let deptId = '';
  const tag = `DHN${Date.now().toString().slice(-6)}`;

  test.beforeAll(async ({ browser }) => {
    test.skip(process.env.DHANA_PENYEDIA !== 'palsu' || test.info().project.name === 'mobile', 'Butuh penyedia palsu; desktop saja.');
    test.setTimeout(180_000);
    const [p] = await sql<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
    const [u] = await sql<{ id: string }[]>`SELECT id::text FROM app_user WHERE email = ${AKUN.kadept.email}`;
    kadeptId = u!.id;
    const [d] = await sql<{ id: string; nama: string }[]>`
      SELECT ur.departemen_id::text AS id, dp.nama FROM user_role ur JOIN departemen dp ON dp.id = ur.departemen_id
      WHERE ur.user_id = ${kadeptId}::uuid AND ur.periode_id = ${p!.id}::uuid AND ur.departemen_id IS NOT NULL LIMIT 1`;
    deptId = d!.id;
    await sql`
      INSERT INTO gantt_chart (scope, departemen_id, periode_id, judul)
      VALUES ('DEPARTEMEN', ${deptId}::uuid, ${p!.id}::uuid, ${`Gantt ${d!.nama}`})
      ON CONFLICT (departemen_id, periode_id) WHERE scope = 'DEPARTEMEN' DO NOTHING`;
    kp = await (await browser.newContext()).newPage();
    await kp.goto('/login', { waitUntil: 'load' });
    await kp.getByLabel(/email/i).fill(AKUN.kadept.email);
    await kp.getByLabel(/password|kata sandi/i).fill(PASSWORD_UJI);
    await kp.getByRole('button', { name: /masuk|login/i }).click();
    await kp.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 60_000 });
    await kp.getByTestId('dhana-buka').click();
  });

  test.afterAll(async () => {
    if (!sql || !kadeptId) return;
    await sql`DELETE FROM kanban_card WHERE judul LIKE ${`${tag}%`}`;
    await sql`DELETE FROM kendala WHERE judul LIKE ${`${tag}%`}`;
    await sql`DELETE FROM gantt_group WHERE nama LIKE ${`${tag}%`}`;
    await sql`DELETE FROM proker WHERE nama LIKE ${`${tag}%`} AND status = 'DRAFT'`;
  });

  for (const [jenis, rujukan] of [
    ['kanban', 'departemen_id'],
    ['kendala', 'departemen_id'],
    ['proker', 'departemen_id'],
    ['gantt', 'chartId'],
  ] as const) {
    test(`draf ${jenis} → pilih rujukan → konfirmasi → tersimpan`, async () => {
      const judul = `${tag} ${jenis}`;
      await kp.getByTestId('dhana-input').fill(`draf ${jenis} ${judul}`);
      await kp.getByTestId('dhana-kirim').click();
      const draf = kp.getByTestId('dhana-kartu-draf').last();
      await expect(draf).toContainText(judul, { timeout: 60_000 });
      // Rujukan wajib kosong → konfirmasi ditolak di kartu tanpa menyimpan apa pun.
      await draf.getByTestId('dhana-draf-konfirmasi').click();
      await expect(draf.getByTestId('dhana-draf-galat')).toContainText(/^Pilih .+ dulu\./);
      await draf.getByTestId(`dhana-draf-rujukan-${rujukan}`).selectOption({ index: 1 });
      await draf.getByTestId('dhana-draf-konfirmasi').click();
      await expect(draf.getByTestId('dhana-draf-hasil')).toBeVisible({ timeout: 60_000 });

      const hitung = {
        kanban: () => sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kanban_card WHERE judul = ${judul} AND departemen_id = ${deptId}::uuid AND assignee_id IS NULL`,
        kendala: () => sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kendala WHERE judul = ${judul} AND departemen_id = ${deptId}::uuid`,
        proker: () => sql<{ n: number }[]>`SELECT count(*)::int AS n FROM proker WHERE nama = ${judul} AND status = 'DRAFT' AND departemen_id = ${deptId}::uuid`,
        gantt: () => sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gantt_task t JOIN gantt_group g ON g.id = t.group_id WHERE g.nama = ${judul}`,
      }[jenis];
      const [r] = await hitung();
      expect(r!.n).toBe(jenis === 'gantt' ? 2 : 1);
    });
  }
});

/** Masuk dengan akun fixture di konteks baru lalu buka panel Dhana. */
async function masukDhana(browser: import('@playwright/test').Browser, email: string): Promise<Page> {
  const p = await (await browser.newContext()).newPage();
  await p.goto('/login', { waitUntil: 'load' });
  await p.getByLabel(/email/i).fill(email);
  await p.getByLabel(/password|kata sandi/i).fill(PASSWORD_UJI);
  await p.getByRole('button', { name: /masuk|login/i }).click();
  await p.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 60_000 });
  await p.getByTestId('dhana-buka').click();
  return p;
}

/** Kirim pesan, (opsional) pilih rujukan pertama, konfirmasi, tunggu hasil. */
async function drafDanKonfirmasi(p: Page, pesan: string, cek: string, rujukan?: string) {
  await p.getByTestId('dhana-input').fill(pesan);
  await p.getByTestId('dhana-kirim').click();
  const draf = p.getByTestId('dhana-kartu-draf').last();
  await expect(draf).toContainText(cek, { timeout: 60_000 });
  if (rujukan) await draf.getByTestId(`dhana-draf-rujukan-${rujukan}`).selectOption({ index: 1 });
  await draf.getByTestId('dhana-draf-konfirmasi').click();
  await expect(draf.getByTestId('dhana-draf-hasil')).toBeVisible({ timeout: 60_000 });
}

/** Task 7: notulensi, draf surat, booking ruangan (Sekum) dan info lomba (pengurus INT/RnD/MIKAT). */
test.describe('aksi notulensi, surat, ruangan, lomba', () => {
  let sp: Page;
  let ruanganBaru: string | null = null;
  const tag = `DHS${Date.now().toString().slice(-6)}`;

  test.beforeAll(async ({ browser }) => {
    test.skip(process.env.DHANA_PENYEDIA !== 'palsu' || test.info().project.name === 'mobile', 'Butuh penyedia palsu; desktop saja.');
    test.setTimeout(180_000);
    const [r] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ruangan WHERE is_active`;
    if (!r!.n) {
      const [b] = await sql<{ id: string }[]>`INSERT INTO ruangan (nama) VALUES (${`${tag} Ruang Uji`}) RETURNING id::text`;
      ruanganBaru = b!.id;
    }
    sp = await masukDhana(browser, AKUN.sekum.email);
  });

  test.afterAll(async () => {
    if (!sql) return;
    await sql`DELETE FROM booking_ruangan WHERE kegiatan LIKE ${`${tag}%`}`;
    await sql`DELETE FROM notulensi WHERE judul LIKE ${`${tag}%`}`;
    await sql`DELETE FROM surat WHERE perihal LIKE ${`${tag}%`} AND status = 'DRAFT'`;
    await sql`DELETE FROM lomba WHERE nama LIKE ${`${tag}%`}`;
    if (ruanganBaru) await sql`DELETE FROM ruangan WHERE id = ${ruanganBaru}::uuid`;
  });

  test('notulensi tersimpan tanpa kehadiran, isi jadi dua paragraf', async () => {
    const judul = `${tag} rapat`;
    await drafDanKonfirmasi(sp, `draf notulensi ${judul}`, judul);
    const [n] = await sql<{ par: number; keputusan: string[] }[]>`
      SELECT jsonb_array_length(konten->'content')::int AS par, keputusan FROM notulensi WHERE judul = ${judul}`;
    expect(n).toMatchObject({ par: 2, keputusan: ['Acara tanggal 20 Maret'] });
  });

  test('draf surat PENGAJUAN tersimpan sebagai DRAFT', async () => {
    const judul = `${tag} permohonan`;
    await drafDanKonfirmasi(sp, `draf surat ${judul}`, judul);
    const [s] = await sql<{ status: string }[]>`SELECT status::text FROM surat WHERE perihal = ${judul}`;
    expect(s?.status).toBe('DRAFT');
    await expect(sp.getByTestId('dhana-draf-hasil').last().getByRole('link')).toHaveAttribute('href', /\/surat\/baru\?id=/);
  });

  test('booking ruangan tersimpan dengan ruangan pilihan', async () => {
    const judul = `${tag} rapat besar`;
    await drafDanKonfirmasi(sp, `draf ruangan ${judul}`, judul, 'ruangan_id');
    const [b] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM booking_ruangan WHERE kegiatan = ${judul}`;
    expect(b!.n).toBe(1);
  });

  test('info lomba oleh pengurus INT/RnD/MIKAT', async ({ browser }) => {
    const kandidat = [AKUN.kadept.email, AKUN.anggota.email];
    const baris = await sql<{ email: string; kode: string }[]>`
      SELECT u.email, d.kode FROM app_user u JOIN user_role ur ON ur.user_id = u.id JOIN departemen d ON d.id = ur.departemen_id
      JOIN periode p ON p.id = ur.periode_id AND p.status = 'AKTIF'
      WHERE u.email = ANY(${kandidat}) AND d.kode IN ('INT', 'RND', 'MIKAT') LIMIT 1`;
    test.skip(baris.length === 0, 'Tidak ada akun uji di departemen INT/RnD/MIKAT.');
    const { email, kode } = baris[0]!;
    const jenis = kode === 'MIKAT' ? 'NON_AKADEMIK' : 'AKADEMIK';
    const lp = await masukDhana(browser, email);
    const nama = `${tag} lomba`;
    await drafDanKonfirmasi(lp, `draf lomba ${jenis} ${nama}`, nama);
    const [l] = await sql<{ jenis: string }[]>`SELECT jenis FROM lomba WHERE nama = ${nama}`;
    expect(l?.jenis).toBe(jenis);
  });
});
