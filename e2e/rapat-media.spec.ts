/**
 * Gate ADR-084: media Rapat Daring lewat Cloudflare Realtime SUNGGUHAN (kamera & mikrofon palsu Chromium).
 *
 *   CF_REALTIME_APP_ID=… CF_REALTIME_APP_TOKEN=… npm run uji -- npx playwright test e2e/rapat-media.spec.ts --project=desktop
 *
 * Dilewati tanpa kunci Cloudflare atau bila RAPAT_SFU=palsu. Host membuat rapat tanpa kamera/mikrofon, tamu masuk lalu
 * menyalakan kamera & mikrofon → host (yang belum menerbitkan apa pun) menerima video dan suara tamu → host menyalakan
 * mikrofon → tamu mendengar host. Menolak database produksi.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';
import postgres from 'postgres';

import { hashSandi } from '../lib/auth/sandi';
import { PASSWORD_UJI } from './fixtures/akun';

const MEDIA_PALSU = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
test.use({ launchOptions: { args: MEDIA_PALSU }, permissions: ['camera', 'microphone'] });
test.describe.configure({ mode: 'serial', timeout: 240_000 });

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
  if (!url) throw new Error('Gate media rapat butuh DIRECT_URL/DATABASE_URL.');
  return url;
}

let sql: ReturnType<typeof postgres>;
const nim = `33395${Date.now().toString().slice(-5)}`;
let userId = '';

test.beforeAll(async () => {
  test.skip(!process.env.CF_REALTIME_APP_TOKEN || process.env.RAPAT_SFU === 'palsu', 'Butuh kunci Cloudflare Realtime sungguhan.');
  test.skip(test.info().project.name === 'mobile', 'Dua konteks peramban: desktop saja.');
  sql = postgres(bacaKoneksi(), { ssl: 'require', max: 1, idle_timeout: 20, onnotice: () => {} });
  const [db] = await sql<{ d: string }[]>`SELECT current_database()::text AS d`;
  if (db!.d === 'neondb') throw new Error('DITOLAK: gate ini menulis data uji; jalankan lewat `npm run uji --`.');
  const [periode] = await sql<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  const [dept] = await sql<{ id: string }[]>`SELECT id::text FROM departemen WHERE kode = 'INT' LIMIT 1`;
  userId = randomUUID();
  await sql`INSERT INTO app_user (id, nama_lengkap, nim, email, is_active) VALUES (${userId}::uuid, ${`Host Media ${nim}`}, ${nim}, ${`${nim}@uji.test`}, true)`;
  await sql`INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES (${userId}::uuid, ${periode!.id}::uuid, 'ANGGOTA', ${dept!.id}::uuid)`;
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

/** Catat jawaban /sfu supaya kegagalan media bisa didiagnosis dari log tes. */
function rekamSfu(page: Page, nama: string) {
  page.on('response', async (r) => {
    if (!r.url().includes('/sfu')) return;
    const badan = await r.text().catch(() => '');
    console.log(`[${nama}] ${r.status()} ${r.request().postData()?.slice(0, 60)} → ${badan.replace(/"sdp":"[^"]*"/g, '"sdp":"…"').slice(0, 400)}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(`[${nama} console] ${m.text().slice(0, 300)}`);
  });
}

test('tamu menyalakan kamera & mikrofon → host menerima video dan suaranya', async ({ page, browser }) => {
  rekamSfu(page, 'host');
  await masuk(page);
  await page.goto('/rapat');
  await page.getByTestId('rapat-buat').click();
  await page.getByLabel('Judul rapat').fill('Rapat Media Uji');
  await page.getByRole('button', { name: 'Buat rapat' }).click();
  await page.waitForURL(/\/rapat\/hmf-[a-z2-9]{4}-[a-z2-9]{2}$/, { timeout: 90_000 }); // kompilasi route dev pertama
  const kode = new URL(page.url()).pathname.split('/').pop()!;
  await page.getByTestId('rapat-masuk').click();
  await expect(page.getByTestId('rapat-ruang')).toBeVisible(TUNGGU);

  const konteksTamu = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const tamu = await konteksTamu.newPage();
  rekamSfu(tamu, 'tamu');
  await tamu.goto(`/gabung/${kode}`);
  await tamu.getByLabel('Nama Anda').fill('Tamu Media');
  await tamu.getByRole('button', { name: 'Gabung' }).click();
  await expect(tamu.getByTestId('rapat-lobi')).toBeVisible(TUNGGU);
  await page.getByRole('tab', { name: /Ruang tunggu/ }).click();
  await page.getByRole('button', { name: 'Izinkan Tamu Media' }).click(TUNGGU);
  await expect(tamu.getByTestId('rapat-ruang')).toBeVisible(TUNGGU);

  await tamu.getByRole('button', { name: 'Nyalakan kamera' }).click();
  await tamu.getByRole('button', { name: 'Nyalakan mikrofon' }).click();
  await expect(tamu.getByRole('button', { name: 'Matikan kamera' })).toBeVisible(TUNGGU);

  // Host menerima video tamu (piksel benar-benar mengalir) dan trek suara tamu.
  await page.waitForFunction(
    () => [...document.querySelectorAll<HTMLVideoElement>('[data-testid=rapat-grid] video')].some((v) => v.videoWidth > 0),
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('audio')].some((a) =>
        (a.srcObject as MediaStream | null)?.getAudioTracks().some((t) => t.readyState === 'live'),
      ),
    undefined,
    { timeout: 30_000 },
  );
  // Host baru menerima di atas (belum pernah menerbitkan apa pun) — kasus uji nyata pemilik. Sekarang host menyalakan
  // mikrofon: tidak boleh diblokir Permissions-Policy, dan tamu harus mendengarnya.
  await page.getByRole('button', { name: 'Nyalakan mikrofon' }).click();
  await expect(page.getByRole('button', { name: 'Matikan mikrofon' })).toBeVisible(TUNGGU);
  await expect(page.getByText('Mikrofon tidak bisa dipakai')).toHaveCount(0);
  // Sebaliknya: tamu mendengar host.
  await tamu.waitForFunction(
    () =>
      [...document.querySelectorAll('audio')].some((a) =>
        (a.srcObject as MediaStream | null)?.getAudioTracks().some((t) => t.readyState === 'live'),
      ),
    undefined,
    { timeout: 30_000 },
  );
  await konteksTamu.close();
});
