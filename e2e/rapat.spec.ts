/**
 * Gate ADR-084: Rapat Daring — sinyal tanpa media (SFU palsu).
 *
 *   RAPAT_SFU=palsu DHANA_PENYEDIA=palsu npm run uji -- npm run test:e2e -- rapat
 *
 * Host (pengurus sementara) membuat rapat → tamu membuka /gabung/<kode> dan menunggu → host mengizinkan → chat,
 * angkat tangan, voting → host menyalakan pencatatan, tamu setuju, transkrip masuk → host mengakhiri → tamu melihat
 * rapat berakhir → hasil rapat berisi ringkasan palsu → Jadikan notulensi membuka form terisi. Menolak database produksi.
 * Juga: lobi pra-gabung (meter mikrofon & pilihan perangkat dengan perangkat palsu Chromium) dan masuk lagi otomatis
 * setelah server menandai peserta KELUAR karena lama tidak cek (HP terkunci / jaringan putus).
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';
import postgres from 'postgres';

import { hashSandi } from '../lib/auth/sandi';
import { PASSWORD_UJI } from './fixtures/akun';

test.describe.configure({ mode: 'serial', timeout: 240_000 });
// Perangkat palsu Chromium untuk lobi pra-gabung (meter mikrofon, daftar perangkat). SFU tetap palsu: tanpa media.
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }, permissions: ['camera', 'microphone'] });

// Server dev mengompilasi route saat pertama dipanggil dan DB uji bisa lambat; pengecekan berkala tiap 2,5 detik.
const TUNGGU = { timeout: 45_000 };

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
  if (!url) throw new Error('Gate rapat butuh DIRECT_URL/DATABASE_URL.');
  return url;
}

let sql: ReturnType<typeof postgres>;
const nim = `33394${Date.now().toString().slice(-5)}`;
let userId = '';
let kode = '';

test.beforeAll(async () => {
  test.skip(process.env.RAPAT_SFU !== 'palsu', 'Gate ini butuh RAPAT_SFU=palsu (rapat tanpa media).');
  test.skip(test.info().project.name === 'mobile', 'Dua konteks peramban: desktop saja.');
  sql = postgres(bacaKoneksi(), { ssl: 'require', max: 1, idle_timeout: 20, onnotice: () => {} });
  const [db] = await sql<{ d: string }[]>`SELECT current_database()::text AS d`;
  if (db!.d === 'neondb') throw new Error('DITOLAK: gate ini menulis data uji; jalankan lewat `npm run uji --`.');
  const [periode] = await sql<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  const [dept] = await sql<{ id: string }[]>`SELECT id::text FROM departemen WHERE kode = 'INT' LIMIT 1`;
  userId = randomUUID();
  await sql`INSERT INTO app_user (id, nama_lengkap, nim, email, is_active) VALUES (${userId}::uuid, ${`Host Rapat ${nim}`}, ${nim}, ${`${nim}@uji.test`}, true)`;
  await sql`INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES (${userId}::uuid, ${periode!.id}::uuid, 'ANGGOTA', ${dept!.id}::uuid)`;
  // SEKUM boleh membuat notulensi — untuk langkah "Jadikan notulensi".
  await sql`INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES (${userId}::uuid, ${periode!.id}::uuid, 'SEKUM', NULL)`;
  await sql`INSERT INTO kredensial (user_id, password_hash) VALUES (${userId}::uuid, ${await hashSandi(PASSWORD_UJI)})`;
});

test.afterAll(async () => {
  if (!sql) return;
  if (userId) {
    await sql`DELETE FROM rapat WHERE dibuat_oleh = ${userId}::uuid`;
    await sql`DELETE FROM sesi_login WHERE user_id = ${userId}::uuid`;
    await sql`DELETE FROM user_role WHERE user_id = ${userId}::uuid`;
    await sql`UPDATE app_user SET is_active = false WHERE id = ${userId}::uuid`;
  }
  await sql.end();
});

async function masuk(page: Page) {
  await page.goto('/login', { waitUntil: 'load' });
  await page.getByLabel(/nim atau email/i).fill(nim);
  await page.getByLabel(/password|kata sandi/i).fill(PASSWORD_UJI);
  await page.getByRole('button', { name: /masuk|login/i }).click();
  await page.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 60_000 });
}

test('host membuat rapat, tamu diizinkan, chat, tangan, voting, lalu rapat diakhiri', async ({ page, browser }) => {
  await masuk(page);
  await page.goto('/rapat');
  await page.getByTestId('rapat-buat').click();
  await page.getByLabel('Judul rapat').fill('Rapat Uji E2E');
  await page.getByRole('button', { name: 'Buat rapat' }).click();
  await page.waitForURL(/\/rapat\/hmf-[a-z2-9]{4}-[a-z2-9]{2}$/, { timeout: 30_000 });
  kode = new URL(page.url()).pathname.split('/').pop()!;
  await page.getByTestId('rapat-masuk').click();
  await expect(page.getByTestId('rapat-ruang')).toBeVisible(TUNGGU);

  const konteksTamu = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const tamu = await konteksTamu.newPage();
  await tamu.goto(`/gabung/${kode}`);
  // Lobi pra-gabung: menyalakan mic memunculkan meter; pengaturan perangkat berisi daftar mikrofon.
  await expect(tamu.getByTestId('rapat-pratinjau')).toBeVisible(TUNGGU);
  await tamu.getByRole('button', { name: 'Nyalakan mikrofon' }).click();
  await expect(tamu.getByRole('meter', { name: 'Level mikrofon' })).toBeVisible(TUNGGU);
  await tamu.getByRole('button', { name: 'Pengaturan perangkat' }).click();
  await expect(tamu.getByLabel('Mikrofon', { exact: true })).not.toHaveValue('');
  await tamu.keyboard.press('Escape');
  await tamu.getByLabel('Nama Anda').fill('Tamu Uji');
  await tamu.getByRole('button', { name: 'Gabung' }).click();
  await expect(tamu.getByTestId('rapat-lobi')).toContainText('Menunggu diizinkan host', TUNGGU);

  await page.getByRole('tab', { name: /Ruang tunggu/ }).click();
  await page.getByRole('button', { name: 'Izinkan Tamu Uji' }).click(TUNGGU);
  await expect(tamu.getByTestId('rapat-ruang')).toBeVisible(TUNGGU);
  // Pilihan di lobi terbawa: tamu masuk dengan mikrofon menyala.
  await expect(tamu.getByRole('button', { name: 'Matikan mikrofon' })).toBeVisible(TUNGGU);

  // Server menandai tamu KELUAR (seperti saat HP terkunci > 25 detik) → tamu masuk lagi sendiri tanpa menekan apa pun.
  await sql`UPDATE rapat_peserta p SET status = 'KELUAR', keluar_pada = now() FROM rapat r
    WHERE r.id = p.rapat_id AND r.kode = ${kode} AND p.nama = 'Tamu Uji'`;
  await sql`UPDATE rapat_sinyal s SET revisi = revisi + 1 FROM rapat r WHERE r.id = s.rapat_id AND r.kode = ${kode}`;
  await expect(tamu.getByTestId('rapat-status')).toContainText('Menyambungkan ulang', TUNGGU);
  await expect(tamu.getByTestId('rapat-status')).toHaveCount(0, TUNGGU);
  await expect(tamu.getByTestId('rapat-ruang')).toBeVisible();
  const [kembali] = await sql<{ status: string }[]>`SELECT p.status FROM rapat_peserta p JOIN rapat r ON r.id = p.rapat_id
    WHERE r.kode = ${kode} AND p.nama = 'Tamu Uji'`;
  expect(kembali!.status).toBe('MASUK');

  await tamu.getByRole('tab', { name: 'Chat' }).click();
  await tamu.getByLabel('Tulis pesan').fill('halo host');
  await tamu.getByRole('button', { name: 'Kirim' }).click();
  await page.getByRole('tab', { name: 'Chat' }).click();
  await expect(page.getByTestId('rapat-chat')).toContainText('halo host', TUNGGU);

  await tamu.getByRole('button', { name: 'Angkat tangan' }).click();
  await page.getByRole('tab', { name: 'Peserta' }).click();
  await expect(page.getByTestId('rapat-antrean-tangan')).toContainText('Tamu Uji (1)', TUNGGU);

  await page.getByRole('button', { name: 'Lainnya' }).click();
  await page.getByRole('button', { name: 'Buat voting' }).click();
  await page.getByLabel('Pertanyaan').fill('Setuju jadwal baru?');
  await page.getByLabel('Opsi 1').fill('Ya');
  await page.getByLabel('Opsi 2').fill('Tidak');
  await page.getByRole('button', { name: 'Mulai voting' }).click();
  const votingTamu = tamu.getByTestId('rapat-voting');
  await expect(votingTamu).toContainText('Setuju jadwal baru?', TUNGGU);
  await votingTamu.getByRole('button', { name: /^Ya/ }).click();
  await expect(votingTamu).toContainText('Ya · 1', TUNGGU);
  await expect(page.getByTestId('rapat-voting')).toContainText('Ya · 1', TUNGGU);

  // Pencatatan: host menyalakan, tamu melihat banner & menyetujui, transkrip masuk lewat route tamu.
  await page.getByRole('button', { name: 'Lainnya' }).click();
  await page.getByRole('button', { name: 'Mulai catat' }).click();
  await expect(tamu.getByTestId('rapat-catat-aktif')).toContainText('Sedang dicatat', TUNGGU);
  // Menutup dengan Escape bukan persetujuan: dialog tetap terbuka sampai peserta memilih.
  await tamu.keyboard.press('Escape');
  await expect(tamu.getByTestId('rapat-catat-setuju')).toHaveAttribute('data-state', 'open');
  await tamu.getByRole('button', { name: 'Mengerti' }).click();
  await expect(tamu.getByTestId('rapat-catat-setuju')).toBeHidden();
  const kirimTranskrip = await konteksTamu.request.post(`/api/rapat/${kode}/transkrip`, {
    data: { potongan: [{ teks: 'Kita sepakat jadwal baru minggu depan.', mulai_pada: new Date().toISOString() }] },
  });
  expect(kirimTranskrip.ok()).toBe(true);

  await page.getByRole('button', { name: 'Akhiri' }).click();
  await page.getByRole('button', { name: 'Akhiri rapat' }).click();
  await expect(tamu.getByText('Rapat telah berakhir')).toBeVisible(TUNGGU);
  await konteksTamu.close();

  // Hasil rapat: ringkasan palsu dibuat di latar setelah rapat diakhiri.
  await page.getByRole('link', { name: 'Lihat hasil rapat' }).click();
  await expect(page.getByTestId('rapat-hasil-ringkasan')).toContainText('Ringkasan palsu', { timeout: 90_000 });
  await expect(page.getByTestId('rapat-hasil')).toContainText('Tamu Uji');
  await page.getByTestId('rapat-jadikan-notulensi').click();
  await expect(page.getByLabel('Judul rapat')).toHaveValue('Rapat Uji E2E', TUNGGU);
  await expect(page.getByLabel('Tempat')).toHaveValue('Rapat daring HMIF Center');
});
