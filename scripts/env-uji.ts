/**
 * env-uji — jalankan perintah apa pun dengan env dari `.env.test` (database Neon `hmif_uji`, ADR-078).
 *
 *   npm run uji -- npm run db:reset
 *   npm run uji -- npm run seed:e2e-auth
 *   npm run uji -- npm run db:test
 *   npm run uji -- npm run test:e2e -- --workers=1
 *
 * Skrip repo dan Next.js sama-sama mendahulukan `process.env` di atas `.env.local`, jadi nilai dari
 * `.env.test` yang dipakai. Perintah ditolak bila `.env.test` belum ada, masih berisi placeholder
 * `ISI_`, ternyata menunjuk database produksi, atau memakai bucket storage produksi (`hmif-private` /
 * `hmif-public`) — berkas uji tidak boleh tercampur dengan berkas aktual.
 *
 * Matikan dev server lain sebelum `test:e2e`: Playwright memakai ulang server yang sudah hidup, dan
 * server itu memuat `.env.local` (produksi).
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { bacaBerkasEnv, targetProduksi } from './jaga-produksi';

const BERKAS = path.join(process.cwd(), '.env.test');
const WAJIB = ['DATABASE_URL', 'DIRECT_URL', 'STORAGE_BUCKET_PRIVATE', 'STORAGE_BUCKET_PUBLIC'];
const BUCKET_PRODUKSI = ['hmif-private', 'hmif-public'];
/**
 * Kredensial Meta di `.env.local` adalah milik produksi; dev server uji tidak boleh memakainya (memanggil Meta
 * sungguhan dan mengubah hasil e2e). Diisi string kosong — Next.js tidak menimpa variabel yang sudah ada.
 * `scripts/cek-ig-graph.ts` tetap menyalinnya sendiri dari `.env.local` untuk uji nyata.
 */
const KUNCI_PRODUKSI_SAJA = ['INSTAGRAM_ACCESS_TOKEN', 'META_APP_SECRET'];

function gagal(pesan: string): never {
  process.stderr.write(`\n  npm run uji: ${pesan}\n\n`);
  process.exit(1);
}

const perintah = process.argv.slice(2).filter((a, i) => !(i === 0 && a === '--'));
if (perintah.length === 0) gagal('sebutkan perintahnya, mis. `npm run uji -- npm run db:reset`.');
if (!fs.existsSync(BERKAS)) gagal('.env.test belum ada. Lihat docs/ai/ENV_SETUP.md § Database uji.');

const env = bacaBerkasEnv(BERKAS);
const kosong = WAJIB.filter((k) => !env[k] || env[k]!.includes('ISI_'));
if (kosong.length > 0) gagal(`isi dulu di .env.test: ${kosong.join(', ')}.`);
const produksi = targetProduksi(env);
if (produksi.length > 0) gagal(`.env.test menunjuk database produksi (${produksi.join(', ')}). Perbaiki dulu.`);
const bucketProd = [env.STORAGE_BUCKET_PRIVATE, env.STORAGE_BUCKET_PUBLIC].filter((b) => BUCKET_PRODUKSI.includes(b!));
if (bucketProd.length > 0) gagal(`.env.test memakai bucket produksi (${bucketProd.join(', ')}). Pakai bucket uji.`);

const u = new URL(env.DIRECT_URL!);
process.stdout.write(`\n  [uji] memakai .env.test (database ${u.pathname.slice(1)} di ${u.hostname.split('.')[0]})\n\n`);

// Satu string + shell: `npm` di Windows adalah skrip .cmd, dan argumen array + shell sudah usang (DEP0190).
const hasil = spawnSync(perintah.join(' '), {
  shell: true,
  stdio: 'inherit',
  env: {
    ...process.env,
    ...Object.fromEntries(KUNCI_PRODUKSI_SAJA.map((k) => [k, ''])),
    ...env,
    HMIF_ENV: 'uji',
  },
});
process.exit(hasil.status ?? 1);
