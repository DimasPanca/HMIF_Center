/**
 * Env untuk unit test yang menyentuh database/storage sungguhan (vitest tidak membaca berkas env).
 *
 * Sumbernya `.env.test` (DB `hmif_uji` + bucket `hmif-uji-*`), BUKAN `.env.local`: sejak data aktual
 * dipakai, `.env.local` menunjuk produksi, dan test ini menulis baris (app_user, audit_log) serta berkas.
 *
 * Gagal aman: bila setelah dimuat DATABASE_URL/DIRECT_URL tetap menunjuk produksi (mis. diekspor di shell),
 * variabel database dibuang sehingga test DB dilewati. Kredensial S3 dibuang bila bucket uji tidak disetel
 * atau menunjuk bucket produksi — adapter S3 memakai bucket produksi bila variabel bucket kosong.
 */

import fs from 'node:fs';
import path from 'node:path';
import { nilaiProduksi } from '@/scripts/jaga-produksi';

const AKAR = path.resolve(import.meta.dirname, '..', '..');
const BUCKET_PRODUKSI = new Set(['hmif-private', 'hmif-public']);
const KUNCI_DB = ['DATABASE_URL', 'DIRECT_URL'] as const;
const KUNCI_S3 = ['AWS_ENDPOINT_URL_S3', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'] as const;

export function muatEnvUji(berkas = path.join(AKAR, '.env.test')): void {
  if (fs.existsSync(berkas)) {
    for (const baris of fs.readFileSync(berkas, 'utf8').split(/\r?\n/)) {
      const t = baris.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i === -1) continue;
      const nama = t.slice(0, i).trim();
      if (!process.env[nama]) process.env[nama] = t.slice(i + 1).trim();
    }
  }

  if (KUNCI_DB.some((k) => nilaiProduksi(process.env[k]))) {
    console.warn('[env-uji] DATABASE_URL/DIRECT_URL menunjuk produksi — test database dilewati.');
    for (const k of KUNCI_DB) delete process.env[k];
  }

  const bucket = [process.env.STORAGE_BUCKET_PRIVATE, process.env.STORAGE_BUCKET_PUBLIC];
  if (process.env.AWS_ACCESS_KEY_ID && bucket.some((b) => !b || BUCKET_PRODUKSI.has(b))) {
    console.warn('[env-uji] bucket uji tidak disetel atau menunjuk produksi — test storage nyata dilewati.');
    for (const k of KUNCI_S3) delete process.env[k];
  }
}
