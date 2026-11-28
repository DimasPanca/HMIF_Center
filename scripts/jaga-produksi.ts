/**
 * jaga-produksi — pengaman supaya skrip uji tidak pernah menulis ke database produksi.
 *
 * Sejak 2026-11-03 proyek Supabase `szashcqawyhpvlvdtskq` berisi data aktual HMIF. Skrip yang
 * menghapus data atau menaruh akun/data uji (`db:reset`, `db:test`, `seed:e2e-*`, `seed:demo`,
 * `test:e2e`) menolak berjalan ke sana. Jalankan semuanya ke proyek "Testing" lewat:
 *
 *   npm run uji -- npm run db:reset
 *
 * (`scripts/env-uji.ts` memuat `.env.test`; lihat docs/ai/ENV_SETUP.md § Database uji.)
 * Pintu darurat yang disengaja: `IZINKAN_DB_PRODUKSI=1`. Jangan dipakai tanpa izin pemilik.
 */

import fs from 'node:fs';
import path from 'node:path';

/** Ref proyek Supabase produksi. Bukan rahasia: ref ini memang tampak di URL publik Supabase. */
export const REF_DB_PRODUKSI = 'szashcqawyhpvlvdtskq';

const KUNCI_TARGET = ['DATABASE_URL', 'DIRECT_URL', 'NEXT_PUBLIC_SUPABASE_URL'] as const;

/** Nama variabel env yang menunjuk proyek produksi (kosong = aman). */
export function targetProduksi(env: Record<string, string | undefined>): string[] {
  return KUNCI_TARGET.filter((k) => env[k]?.includes(REF_DB_PRODUKSI));
}

/** Membaca `.env.local` (atau berkas lain) tanpa dependency; nilai kosong dilewati. */
export function bacaBerkasEnv(berkas = path.join(process.cwd(), '.env.local')): Record<string, string> {
  const env: Record<string, string> = {};
  if (!fs.existsSync(berkas)) return env;
  for (const baris of fs.readFileSync(berkas, 'utf8').split(/\r?\n/)) {
    const t = baris.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    const nilai = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    if (nilai) env[t.slice(0, i).trim()] = nilai;
  }
  return env;
}

/**
 * Hentikan proses bila `env` menunjuk DB produksi. Dipanggil sebelum koneksi atau penulisan apa pun.
 * `env` = gabungan `.env.local` dan `process.env` seperti yang dipakai skrip pemanggil.
 */
export function tolakBilaProduksi(perintah: string, env: Record<string, string | undefined>): void {
  const kena = targetProduksi(env);
  if (kena.length === 0 || env.IZINKAN_DB_PRODUKSI === '1') return;
  process.stderr.write(
    `\n  DITOLAK: "${perintah}" menulis data uji, tetapi ${kena.join(', ')} menunjuk database produksi` +
      `\n  (berisi data aktual sejak 2026-11-03). Jalankan ke DB uji:` +
      `\n\n    npm run uji -- npm run ${perintah}\n\n`,
  );
  process.exit(1);
}
