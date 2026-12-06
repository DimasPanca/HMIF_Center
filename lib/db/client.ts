/**
 * Klien Prisma — server-only.
 *
 * Berdampingan dengan `lib/db/connection.ts` yang memakai postgres.js. Bukan
 * duplikasi: skrip administratif dan migrasi butuh SQL mentah dan koneksi sesi,
 * sedangkan kode aplikasi butuh tipe dan relasi. Keduanya menunjuk database
 * yang sama.
 *
 * Sumber: SYSTEM_DESIGN §14.2 · docs/ai/tasks/P1-fondasi.md T-043
 */

import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaClient } from '@prisma/client';

// Modul ini menyentuh kredensial database dan tidak boleh pernah ikut ke bundle
// browser. Penjaga runtime, melengkapi `npm run check:secrets` yang memeriksa
// berkas ber-"use client" secara statis.
if (typeof window !== 'undefined') {
  throw new Error(
    'lib/db/client.ts adalah modul server-only dan tidak boleh diimpor dari sisi klien.',
  );
}

/**
 * Menambahkan `pgbouncer=true` bila belum ada.
 *
 * Supabase transaction pooler memberi koneksi backend yang berbeda antar
 * perintah. Tanpa parameter ini Prisma tetap membuat prepared statement, lalu
 * gagal dengan "prepared statement s0 already exists" atau "does not exist" —
 * secara acak, hanya di bawah beban, dan tidak pernah saat pengembangan.
 *
 * Dikerjakan di sini, bukan diserahkan ke isi environment variable, karena
 * satu deployment yang lupa menambahkannya menghasilkan kegagalan yang sangat
 * sulit dilacak dan hanya muncul di produksi.
 */
function urlPooler(url: string): string {
  if (url.includes('pgbouncer=')) return url;
  return url + (url.includes('?') ? '&' : '?') + 'pgbouncer=true';
}

/**
 * URL untuk driver Neon (ADR-078): hanya `sslmode` yang dipertahankan. Parameter khusus Prisma/pgbouncer
 * (`pgbouncer`, `connect_timeout`, `channel_binding`) akan dikirim sebagai parameter startup dan ditolak.
 */
function urlNeon(url: string): string {
  const u = new URL(url);
  for (const k of [...u.searchParams.keys()]) if (k !== 'sslmode') u.searchParams.delete(k);
  return u.toString();
}

/** true bila DATABASE_URL menunjuk host Neon. */
function hostNeon(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

function buatKlien(): PrismaClient {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('Environment variable DATABASE_URL belum diisi. Jalankan: npm run check:env');
  }

  // Batas transaksi interaktif. Kosong = bawaan Prisma (5 detik).
  const batas = Number(process.env.PRISMA_TX_TIMEOUT_MS);
  const opsi = {
    log: (process.env.NODE_ENV === 'production' ? ['error'] : ['warn', 'error']) as ('warn' | 'error')[],
    ...(batas > 0 ? { transactionOptions: { timeout: batas, maxWait: batas } } : {}),
  };

  // Neon (ADR-078): lewat driver adapter `@neondatabase/serverless` (WebSocket, port 443), bukan engine
  // TCP bawaan Prisma. Alasannya: engine Rust tidak punya fallback IPv4 — di jaringan yang sebagian alamat
  // IPv6 Neon-nya tak terjangkau, koneksinya macet sampai pool timeout. Driver berbasis Node memakai
  // happy-eyeballs, dan WebSocket adalah jalur yang direkomendasikan Neon untuk serverless (Vercel).
  if (hostNeon(url)) {
    if (typeof WebSocket === 'undefined') {
      throw new Error('Driver Neon butuh WebSocket bawaan Node 22+. Jalankan dengan Node 22 (lihat .nvmrc).');
    }
    return new PrismaClient({ adapter: new PrismaNeon({ connectionString: urlNeon(url) }), ...opsi });
  }

  return new PrismaClient({ datasources: { db: { url: urlPooler(url) } }, ...opsi });
}

// Singleton. Tanpa ini, hot reload Next.js membuat pool baru setiap kali
// berkas berubah sampai kuota koneksi Supabase habis.
const global_ = globalThis as unknown as { __hmifPrisma?: PrismaClient };

/**
 * MALAS, bukan langsung. Klien baru dibuat saat method pertama dipakai.
 *
 * Versi pertama berbunyi `export const db = global_.__hmifPrisma ?? buatKlien()`,
 * dan itu membaca DATABASE_URL saat modulnya DIIMPOR. Akibatnya:
 *
 *   - `npm run verify` gagal di mesin yang belum memegang kredensial database,
 *     walau seluruh test yang gagal itu memang melewati bagian databasenya.
 *     Berkas test yang sekadar mengimpor lib/auth/session.ts ikut jatuh.
 *   - `next build` mengevaluasi modul yang diimpor. Satu halaman yang
 *     mengimpor tipe dari sini akan menggagalkan build Vercel bila env-nya
 *     belum lengkap, dengan pesan yang menunjuk ke dalam node_modules.
 *
 * Kegagalannya tetap keras dan tetap menyebut nama variabelnya — hanya
 * terjadi pada saat yang benar, yaitu saat database sungguh-sungguh dipakai.
 *
 * Pola yang sama dipakai `lib/storage/index.ts` dan
 * `lib/storage/supabase-adapter.ts`, dengan alasan yang sama persis.
 */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop: string | symbol) {
    global_.__hmifPrisma ??= buatKlien();
    const nilai = Reflect.get(global_.__hmifPrisma as object, prop) as unknown;
    return typeof nilai === 'function' ? nilai.bind(global_.__hmifPrisma) : nilai;
  },
});
