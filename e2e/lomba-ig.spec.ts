/**
 * Gate ADR-085: panel "Sumber Instagram" di tab Lomba.
 *
 *   npm run uji -- npm run test:e2e -- lomba-ig --project=desktop
 *
 * Env uji tidak berisi token Graph API → panel menyatakan "belum disiapkan Admin" (bukan bukti integrasi
 * Meta; itu scripts/cek-ig-graph.ts). Pengurus Internal menambah & menonaktifkan akun sumber; pengurus
 * departemen lain tidak melihat panel. Menolak berjalan terhadap database produksi.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { hashSandi } from '../lib/auth/sandi';
import { PASSWORD_UJI } from './fixtures/akun';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const AKUN_IG = 'uji_akun';

function bacaKoneksi(): string {
  const env: Record<string, string> = {};
  const berkas = path.resolve('.env.local');
  if (fs.existsSync(berkas)) {
    for (const b of fs.readFileSync(berkas, 'utf8').split(/\r?\n/)) {
      const i = b.indexOf('=');
      if (i > 0 && !b.trimStart().startsWith('#'))
        env[b.slice(0, i).trim()] = b
          .slice(i + 1)
          .trim()
          .replace(/^["']|["']$/g, '');
    }
  }
  const url =
    process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? env.DIRECT_URL ?? env.DATABASE_URL;
  if (!url) throw new Error('Gate lomba-ig butuh DIRECT_URL/DATABASE_URL.');
  return url;
}

let sql: ReturnType<typeof postgres>;
const akun: Record<'int' | 'lain', { id: string; nim: string }> = {
  int: { id: randomUUID(), nim: `33394${Date.now().toString().slice(-5)}` },
  lain: { id: randomUUID(), nim: `33395${Date.now().toString().slice(-5)}` },
};

test.beforeAll(async () => {
  test.skip(test.info().project.name === 'mobile', 'Akun sementara: desktop saja.');
  test.setTimeout(180_000);
  sql = postgres(bacaKoneksi(), { ssl: 'require', max: 1, idle_timeout: 20, onnotice: () => {} });
  const [db] = await sql<{ d: string }[]>`SELECT current_database()::text AS d`;
  if (db!.d === 'neondb')
    throw new Error('DITOLAK: gate ini menulis data uji; jalankan lewat `npm run uji --`.');
  const [periode] = await sql<
    { id: string }[]
  >`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  const dept = await sql<
    { id: string; kode: string }[]
  >`SELECT id::text, kode FROM departemen WHERE kode IN ('INT', 'EKS')`;
  const idDept = (k: string) => dept.find((d) => d.kode === k)!.id;
  for (const [k, a] of Object.entries(akun)) {
    await sql`INSERT INTO app_user (id, nama_lengkap, nim, email, is_active) VALUES (${a.id}::uuid, ${`Uji IG ${a.nim}`}, ${a.nim}, ${`${a.nim}@uji.test`}, true)`;
    await sql`INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES (${a.id}::uuid, ${periode!.id}::uuid, 'ANGGOTA', ${idDept(k === 'int' ? 'INT' : 'EKS')}::uuid)`;
    await sql`INSERT INTO kredensial (user_id, password_hash) VALUES (${a.id}::uuid, ${await hashSandi(PASSWORD_UJI)})`;
  }
  await sql`DELETE FROM ig_akun_sumber WHERE username = ${AKUN_IG}`;
});

test.afterAll(async () => {
  if (!sql) return;
  await sql`DELETE FROM ig_akun_sumber WHERE username = ${AKUN_IG}`;
  for (const a of Object.values(akun)) {
    await sql`DELETE FROM sesi_login WHERE user_id = ${a.id}::uuid`;
    await sql`UPDATE app_user SET is_active = false WHERE id = ${a.id}::uuid`;
  }
  await sql.end();
});

async function masuk(page: Page, nim: string) {
  await page.goto('/login', { waitUntil: 'load' });
  await page.getByLabel(/nim atau email/i).fill(nim);
  await page.getByLabel(/password|kata sandi/i).fill(PASSWORD_UJI);
  await page.getByRole('button', { name: /masuk|login/i }).click();
  await page.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 60_000 });
}

test('pengurus Internal melihat status dan mengelola akun sumber', async ({ page }) => {
  await masuk(page, akun.int.nim);
  await page.goto('/ruang/internal?tab=lomba');
  const panel = page.getByTestId('ig-panel');
  await expect(panel).toContainText('belum disiapkan Admin', { timeout: 30_000 });
  await expect(panel.getByTestId('ig-ambil')).toHaveCount(0);

  await panel.getByText('Rincian').click();
  await panel.getByLabel('Tambah akun Instagram').fill(`@${AKUN_IG}`);
  await panel.getByRole('button', { name: 'Tambah' }).click();
  const baris = panel.getByTestId(`ig-akun-${AKUN_IG}`);
  await expect(baris).toContainText(`@${AKUN_IG}`, { timeout: 30_000 });
  await baris.getByRole('button', { name: 'Nonaktifkan' }).click();
  await expect(baris.getByText('Nonaktif', { exact: true })).toBeVisible({ timeout: 30_000 });
  const [r] = await sql<
    { aktif: boolean }[]
  >`SELECT aktif FROM ig_akun_sumber WHERE username = ${AKUN_IG}`;
  expect(r!.aktif).toBe(false);
});

test('daftar lomba: mendatang, saring jenis, cari, dan detail yang bisa dibuka', async ({
  page,
}) => {
  const dasar = `Uji Daftar ${Date.now()}`;
  const [periode] = await sql<
    { id: string }[]
  >`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  const sisip = (nama: string, tenggat: string | null, ext: Record<string, string>) => sql`
    INSERT INTO lomba (periode_id, jenis, nama, kategori, bidang, penyelenggara, keterangan, tenggat, tenggat_teks, tautan, catatan, status, validasi, biaya, hadiah, format)
    VALUES (${periode!.id}::uuid, 'AKADEMIK', ${nama}, 'Nasional', ${ext.bidang ?? ''}, 'Univ Uji', ${ext.keterangan ?? ''}, ${tenggat}::date, '',
      'https://contoh.id/l', '', 'KANDIDAT_AI', '{}'::jsonb, ${ext.biaya ?? null}, ${ext.hadiah ?? null}, ${ext.format ?? null})`;
  await sisip(`${dasar} Esai Nasional`, '2099-02-01', {
    keterangan: 'Esai tema energi untuk mahasiswa S1.',
    biaya: 'Gratis',
    hadiah: 'Total Rp10.000.000',
    format: 'ONLINE',
  });
  await sisip(`${dasar} BPC Startup`, null, {
    bidang: 'Bisnis',
    biaya: 'Rp150.000/tim',
    format: 'OFFLINE',
  });
  try {
    await masuk(page, akun.int.nim);
    await page.goto('/ruang/internal?tab=lomba');
    await expect(page.getByTestId('lomba-tampilan-aktif')).toHaveText('Mendatang', {
      timeout: 30_000,
    });
    await page.getByTestId('lomba-cari').fill(dasar);
    const tabel = page.getByTestId('lomba-tabel');
    await expect(tabel.getByRole('row').filter({ hasText: dasar })).toHaveCount(2);
    await expect(tabel.getByTestId('lomba-tanpa-tenggat')).toBeVisible();

    await page.getByTestId('lomba-kelompok-BISNIS').click();
    await expect(tabel.getByRole('row').filter({ hasText: dasar })).toHaveCount(1);
    await expect(tabel).toContainText('BPC Startup');
    await page.getByTestId('lomba-kelompok-SEMUA').click();

    const esai = tabel.getByRole('row').filter({ hasText: `${dasar} Esai Nasional` });
    await expect(esai.getByTestId('lomba-detail')).toContainText('Gratis');
    await expect(tabel.getByTestId('lomba-isi-detail')).toHaveCount(0);
    await esai.getByTestId('lomba-buka-detail').click();
    await expect(tabel.getByTestId('lomba-isi-detail')).toContainText('Total Rp10.000.000');
    await page.screenshot({ path: test.info().outputPath('lomba-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: test.info().outputPath('lomba-hp.png'), fullPage: true });
  } finally {
    await sql`DELETE FROM lomba WHERE nama LIKE ${dasar + '%'}`;
  }
});

test('pengurus departemen lain tidak melihat panel dan ditolak API', async ({ page }) => {
  await masuk(page, akun.lain.nim);
  await page.goto('/ruang/internal?tab=lomba');
  await expect(page.getByTestId('ig-panel')).toHaveCount(0);
  const r = await page.request.get('/api/lomba/ig');
  expect(r.status()).toBe(403);
  const t = await page.request.post('/api/lomba/ig/akun', { data: { username: 'uji_tolak' } });
  expect(t.status()).toBe(403);
  expect(
    (
      await page.request.patch('/api/lomba/ig/akun', {
        data: { username: 'infolomba', aktif: false },
      })
    ).status(),
  ).toBe(403);
  expect((await page.request.post('/api/lomba/ig/antrean/UJI_TOLAK')).status()).toBe(403);
  expect((await page.request.post('/api/lomba/ig', { data: { aksi: 'ambil' } })).status()).toBe(
    403,
  );
});

test('tanpa sesi: 401', async ({ request }) => {
  expect((await request.get('/api/lomba/ig')).status()).toBe(401);
  expect((await request.post('/api/lomba/ig', { data: { aksi: 'ambil' } })).status()).toBe(401);
  expect(
    (await request.post('/api/lomba/ig/akun', { data: { username: 'uji_tolak' } })).status(),
  ).toBe(401);
  expect(
    (
      await request.patch('/api/lomba/ig/akun', { data: { username: 'infolomba', aktif: false } })
    ).status(),
  ).toBe(401);
  expect((await request.post('/api/lomba/ig/antrean/UJI_TOLAK')).status()).toBe(401);
});
