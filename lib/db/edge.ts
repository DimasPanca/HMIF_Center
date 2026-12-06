/**
 * Kueri database dari EDGE runtime (middleware) lewat driver HTTP Neon (ADR-078).
 *
 * Prisma dan postgres.js menuntut Node runtime dan koneksi TCP; middleware berjalan di edge. Driver
 * `@neondatabase/serverless` mengirim satu kueri per permintaan HTTPS, cukup untuk dua hal kecil di sini:
 * memverifikasi token sesi dan menaikkan penghitung pembatas laju. Aman juga dipakai di Node.
 *
 * Env dibaca saat dipakai pertama kali (bukan di tingkat modul) supaya `next build` tidak gagal di
 * lingkungan tanpa DATABASE_URL.
 */

import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

let klien: NeonQueryFunction<false, false> | null = null;

/** `null` bila DATABASE_URL tidak diisi atau bukan Neon (mis. Postgres lokal untuk tes). */
export function sqlEdge(): NeonQueryFunction<false, false> | null {
  if (klien) return klien;
  const url = process.env.DATABASE_URL;
  if (!url || !/\.neon\.tech/.test(url)) return null;
  // Parameter khusus Prisma/PgBouncer (pgbouncer, connect_timeout) tidak dikenal driver HTTP.
  const u = new URL(url);
  for (const k of [...u.searchParams.keys()]) if (k !== 'sslmode') u.searchParams.delete(k);
  klien = neon(u.toString());
  return klien;
}
