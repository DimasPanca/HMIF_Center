/**
 * Gate ADR-081: Admin mereset password pengguna, pengguna wajib membuat password baru.
 *
 *   npm run uji -- npm run test:e2e -- reset-sandi
 *
 * 1. Admin → Pengguna: tombol Reset password ada untuk orang lain, tidak untuk dirinya sendiri.
 * 2. Reset → kredensial.wajib_ganti menyala, sesi pengguna diakhiri, audit RESET_PASSWORD tanpa password.
 * 3. Pengguna masuk dengan password sementara → dialihkan ke /ganti-password, dasbor tertutup.
 * 4. Ganti password → kembali ke beranda; wajib_ganti padam; password baru bisa dipakai masuk.
 *
 * Memakai akun sementara (dibuat & dinonaktifkan di sini) supaya akun fixture lain tidak terganggu.
 * Menolak berjalan terhadap database produksi.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Browser, type Page } from '@playwright/test';
import postgres from 'postgres';

import { hashSandi } from '../lib/auth/sandi';
import { AKUN, PASSWORD_UJI } from './fixtures/akun';

test.describe.configure({ mode: 'serial', timeout: 180_000 });

const SEMENTARA = 'Sementara9x';
const AKHIR = 'MilikSendiri7q';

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
  if (!url) throw new Error('Gate reset password butuh DIRECT_URL/DATABASE_URL.');
  return url;
}

async function masuk(browser: Browser, identitas: string, sandi: string): Promise<Page> {
  const p = await (await browser.newContext()).newPage();
  await p.goto('/login', { waitUntil: 'load' });
  await p.getByLabel(/nim atau email/i).fill(identitas);
  await p.getByLabel(/password|kata sandi/i).fill(sandi);
  await p.getByRole('button', { name: /masuk|login/i }).click();
  await p.waitForURL((x) => !x.pathname.startsWith('/login'), { timeout: 60_000 });
  return p;
}

let sql: ReturnType<typeof postgres>;
const nim = `33392${Date.now().toString().slice(-5)}`;
const nama = `Uji Reset ${nim}`;
let target = '';

test.beforeAll(async () => {
  test.skip(test.info().project.name === 'mobile', 'Satu akun sementara: desktop saja.');
  test.setTimeout(180_000);
  sql = postgres(bacaKoneksi(), { ssl: 'require', max: 1, idle_timeout: 20, onnotice: () => {} });
  const [db] = await sql<{ d: string }[]>`SELECT current_database()::text AS d`;
  if (db!.d === 'neondb') throw new Error('DITOLAK: gate ini menulis akun uji; jalankan lewat `npm run uji --`.');
  const [periode] = await sql<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  const [dept] = await sql<{ id: string }[]>`SELECT id::text FROM departemen WHERE is_active ORDER BY kode LIMIT 1`;
  target = randomUUID();
  await sql`INSERT INTO app_user (id, nama_lengkap, nim, email, is_active) VALUES (${target}::uuid, ${nama}, ${nim}, ${`${nim}@uji.test`}, true)`;
  await sql`INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES (${target}::uuid, ${periode!.id}::uuid, 'ANGGOTA', ${dept!.id}::uuid)`;
  await sql`INSERT INTO kredensial (user_id, password_hash) VALUES (${target}::uuid, ${await hashSandi(PASSWORD_UJI)})`;
});

test.afterAll(async () => {
  if (!sql) return;
  if (target) {
    await sql`DELETE FROM sesi_login WHERE user_id = ${target}::uuid`;
    await sql`UPDATE app_user SET is_active = false WHERE id = ${target}::uuid`;
  }
  await sql.end();
});

test('Admin mereset password; pengguna wajib membuat password baru', async ({ browser }) => {
  // Sesi lama pengguna, untuk membuktikan reset mengakhirinya.
  const lama = await masuk(browser, nim, PASSWORD_UJI);
  await expect(lama).not.toHaveURL(/ganti-password/);

  const admin = await masuk(browser, AKUN.admin.email, PASSWORD_UJI);
  await admin.goto('/admin/pengguna');
  await admin.getByLabel('Cari pengguna').fill(nim);
  await expect(admin.getByRole('button', { name: `Reset password ${AKUN.admin.namaLengkap}` })).toHaveCount(0);
  await admin.getByRole('button', { name: `Reset password ${nama}` }).click();

  const form = admin.getByTestId('reset-sandi-form');
  await form.getByTestId('reset-sandi-baru').fill(SEMENTARA);
  await form.getByTestId('reset-sandi-ulang').fill('BedaSekali1');
  await form.getByTestId('reset-sandi-simpan').click();
  await expect(form.getByTestId('reset-sandi-galat')).toContainText('sama persis');
  await form.getByTestId('reset-sandi-ulang').fill(SEMENTARA);
  await form.getByTestId('reset-sandi-simpan').click();
  await expect(admin.getByText(`Password sementara ${nama} sudah disetel`)).toBeVisible({ timeout: 30_000 });

  const [k] = await sql<{ wajib: boolean; sesi: number }[]>`
    SELECT k.wajib_ganti AS wajib, (SELECT count(*)::int FROM sesi_login s WHERE s.user_id = k.user_id) AS sesi
    FROM kredensial k WHERE k.user_id = ${target}::uuid`;
  expect(k).toEqual({ wajib: true, sesi: 0 });
  const audit = await sql<{ nilai: string }[]>`
    SELECT nilai_baru::text AS nilai FROM audit_log WHERE aksi = 'RESET_PASSWORD' AND entitas_id = ${target}`;
  expect(audit).toHaveLength(1);
  expect(audit[0]!.nilai).not.toContain(SEMENTARA);
  expect(audit[0]!.nilai).not.toContain('scrypt');

  // Sesi lama sudah berakhir: halaman dasbor kembali ke login.
  await lama.goto('/');
  await expect(lama).toHaveURL(/\/login/);

  // Masuk dengan password sementara → wajib ganti; dasbor tertutup.
  const p = await masuk(browser, nim, SEMENTARA);
  await expect(p).toHaveURL(/\/ganti-password/);
  await p.goto('/proker');
  await expect(p).toHaveURL(/\/ganti-password/);
  await expect(p.getByText('Admin baru saja menyetel password sementara')).toBeVisible();
  await p.getByTestId('ganti-sandi-lama').fill(SEMENTARA);
  await p.getByTestId('ganti-sandi-baru').fill(AKHIR);
  await p.getByTestId('ganti-sandi-ulang').fill(AKHIR);
  await p.getByTestId('ganti-sandi-simpan').click();
  await p.waitForURL((x) => !x.pathname.startsWith('/ganti-password'), { timeout: 60_000 });

  const [k2] = await sql<{ wajib: boolean }[]>`SELECT wajib_ganti AS wajib FROM kredensial WHERE user_id = ${target}::uuid`;
  expect(k2!.wajib).toBe(false);
  const akhir = await masuk(browser, nim, AKHIR);
  await expect(akhir).not.toHaveURL(/ganti-password/);
});
