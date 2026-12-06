/**
 * akun-uji — pembantu bersama untuk skrip seed akun uji (ADR-078).
 *
 * Sejak login tidak lagi lewat Supabase Auth, akun = baris `app_user` + baris `kredensial` (hash scrypt).
 * Tidak ada Admin API yang perlu dipanggil: cukup koneksi database. Pemanggil WAJIB sudah memanggil
 * `tolakBilaProduksi` — modul ini menulis password yang diketahui umum.
 */

import { randomUUID } from 'node:crypto';

import type { Sql } from 'postgres';

import { PASSWORD_UJI } from '../e2e/fixtures/akun';
import { hashSandi } from '../lib/auth/sandi';

/** id `app_user` untuk email ini bila sudah ada; bila belum, UUID baru (baris dibuat pemanggil). */
export async function idAkunUji(sql: Sql, email: string): Promise<{ id: string; baru: boolean }> {
  const [ada] = await sql<{ id: string }[]>`SELECT id FROM app_user WHERE lower(email) = lower(${email}) LIMIT 1`;
  return ada ? { id: ada.id, baru: false } : { id: randomUUID(), baru: true };
}

/**
 * Menyetel password akun (bawaan PASSWORD_UJI) dan mengakhiri sesinya, supaya keadaannya pasti apa pun yang
 * terjadi sebelumnya. Baris `app_user` harus sudah ada (FK).
 */
export async function setelSandiUji(sql: Sql, userId: string, sandi: string = PASSWORD_UJI): Promise<void> {
  const hash = await hashSandi(sandi);
  await sql`
    INSERT INTO kredensial (user_id, password_hash, diubah_at)
    VALUES (${userId}::uuid, ${hash}, now())
    ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, diubah_at = now()`;
  await sql`DELETE FROM sesi_login WHERE user_id = ${userId}::uuid`;
}
