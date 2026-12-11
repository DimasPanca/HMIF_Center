/**
 * Gate ADR-082: info lomba hybrid (poster / link → AI → form tambah lomba terisi).
 *
 *   DHANA_PENYEDIA=palsu npm run uji -- npm run test:e2e -- lomba-ekstrak
 *
 * 1. Pengurus Internal membuka Ruang Internal → Lomba → "Dari poster / link".
 * 2. Link ke host internal ditolak; poster diunggah → form "Tambah lomba" terbuka berisi draf AI.
 * 3. Simpan → baris lomba tersimpan lewat POST /api/lomba biasa (status MANUAL).
 *
 * Akun Internal sementara dibuat & dinonaktifkan di sini. Menolak berjalan terhadap database produksi.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { expect, test } from '@playwright/test';
import postgres from 'postgres';

import { hashSandi } from '../lib/auth/sandi';
import { PASSWORD_UJI } from './fixtures/akun';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const NAMA_DRAF = 'Lomba Poster Palsu Uji';
// PNG 1×1 piksel: isinya tidak dibaca penyedia palsu.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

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
  if (!url) throw new Error('Gate lomba-ekstrak butuh DIRECT_URL/DATABASE_URL.');
  return url;
}

let sql: ReturnType<typeof postgres>;
const nim = `33393${Date.now().toString().slice(-5)}`;
let userId = '';

test.beforeAll(async () => {
  test.skip(process.env.DHANA_PENYEDIA !== 'palsu', 'Gate ini butuh DHANA_PENYEDIA=palsu (penyedia AI palsu).');
  test.skip(test.info().project.name === 'mobile', 'Satu akun sementara: desktop saja.');
  test.setTimeout(180_000);
  sql = postgres(bacaKoneksi(), { ssl: 'require', max: 1, idle_timeout: 20, onnotice: () => {} });
  const [db] = await sql<{ d: string }[]>`SELECT current_database()::text AS d`;
  if (db!.d === 'neondb') throw new Error('DITOLAK: gate ini menulis data uji; jalankan lewat `npm run uji --`.');
  const [periode] = await sql<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  const [dept] = await sql<{ id: string }[]>`SELECT id::text FROM departemen WHERE kode = 'INT' LIMIT 1`;
  userId = randomUUID();
  await sql`INSERT INTO app_user (id, nama_lengkap, nim, email, is_active) VALUES (${userId}::uuid, ${`Uji Lomba ${nim}`}, ${nim}, ${`${nim}@uji.test`}, true)`;
  await sql`INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES (${userId}::uuid, ${periode!.id}::uuid, 'ANGGOTA', ${dept!.id}::uuid)`;
  await sql`INSERT INTO kredensial (user_id, password_hash) VALUES (${userId}::uuid, ${await hashSandi(PASSWORD_UJI)})`;
  await sql`DELETE FROM lomba WHERE nama = ${NAMA_DRAF}`;
});

test.afterAll(async () => {
  if (!sql) return;
  await sql`DELETE FROM lomba WHERE nama = ${NAMA_DRAF}`;
  if (userId) {
    await sql`DELETE FROM sesi_login WHERE user_id = ${userId}::uuid`;
    await sql`UPDATE app_user SET is_active = false WHERE id = ${userId}::uuid`;
  }
  await sql.end();
});

test('poster dibaca AI, form tambah lomba terisi, lalu disimpan', async ({ page }) => {
  await page.goto('/login', { waitUntil: 'load' });
  await page.getByLabel(/nim atau email/i).fill(nim);
  await page.getByLabel(/password|kata sandi/i).fill(PASSWORD_UJI);
  await page.getByRole('button', { name: /masuk|login/i }).click();
  await page.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 60_000 });

  await page.goto('/ruang/internal?tab=lomba');
  await page.getByTestId('lomba-ekstrak').click();
  const dialog = page.getByTestId('ekstrak-lomba-form');

  // Link ke host internal ditolak server.
  await dialog.getByTestId('ekstrak-lomba-tautan').fill('http://localhost:3000/admin');
  await dialog.getByTestId('ekstrak-lomba-baca').click();
  // Klik pertama mengompilasi rute di dev server; beri waktu lebih dari 5 dtk bawaan.
  await expect(dialog.getByTestId('ekstrak-lomba-galat')).toContainText('halaman web publik', { timeout: 30_000 });

  await dialog.getByTestId('ekstrak-lomba-tautan').fill('');
  await dialog.getByTestId('ekstrak-lomba-poster').setInputFiles({ name: 'poster.png', mimeType: 'image/png', buffer: PNG });
  await dialog.getByTestId('ekstrak-lomba-baca').click();

  const form = page.getByTestId('form-lomba');
  await expect(form.getByTestId('lomba-isian-ai')).toBeVisible({ timeout: 60_000 });
  await expect(form.getByLabel('Nama kegiatan')).toHaveValue(NAMA_DRAF);
  await expect(form.getByLabel('Link pendaftaran')).toHaveValue('https://lomba-uji.example/daftar');
  await expect(form.getByLabel('Tanggal tenggat')).toHaveValue('2027-01-20');
  // ADR-085: kolom detail dari AI ikut terisi; bagian berlipat sudah terbuka karena ada isian.
  await expect(form.getByLabel('Hadiah')).toHaveValue('Total Rp5 juta');
  await expect(form.getByLabel('Sasaran peserta')).toHaveValue('Mahasiswa aktif D3/S1');
  await form.getByLabel('Biaya pendaftaran').fill('Gratis');
  await form.getByLabel('Format').selectOption('HIBRIDA');
  await form.getByRole('button', { name: 'Simpan' }).click();
  await expect(form).toBeHidden({ timeout: 30_000 });

  const baris = await sql<{ status: string; tenggat: string; dibuat_oleh: string; biaya: string; format: string }[]>`
    SELECT status, tenggat::text, dibuat_oleh::text, biaya, format FROM lomba WHERE nama = ${NAMA_DRAF}`;
  expect(baris).toEqual([{ status: 'MANUAL', tenggat: '2027-01-20', dibuat_oleh: userId, biaya: 'Gratis', format: 'HIBRIDA' }]);

  await page.goto('/ruang/internal?tab=lomba&bulan=2027-01');
  await expect(page.getByText(NAMA_DRAF)).toBeVisible();
  // Baris milik tes ini saja: DB uji bisa berisi kandidat lain (mis. hasil uji Instagram nyata) yang juga "Gratis".
  const detail = page.getByRole('row').filter({ hasText: NAMA_DRAF }).getByTestId('lomba-detail');
  await expect(detail).toContainText('Hibrida');
});
