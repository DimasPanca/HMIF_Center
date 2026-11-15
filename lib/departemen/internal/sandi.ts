/**
 * Penyandian aspirasi (ADR-066): AES-256-GCM dengan kunci `ASPIRASI_KUNCI` (32 byte, base64).
 * SERVER-ONLY.
 *
 * Bentuk tersimpan: `v1.<iv>.<tag>.<data>` (base64url). Database, backup, dan dashboard Supabase
 * hanya melihat sandi; isinya terbaca hanya oleh aplikasi saat Kadept Internal atau Ketua
 * membukanya. Kunci yang hilang berarti aspirasi lama tidak bisa dibaca lagi, jadi kunci wajib
 * disimpan juga di tempat aman di luar Vercel.
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/internal/sandi.ts adalah modul server-only.');

const ALGORITMA = 'aes-256-gcm';

function kunci(nilai = process.env.ASPIRASI_KUNCI): Buffer | null {
  if (!nilai) return null;
  const b = Buffer.from(nilai, 'base64');
  return b.length === 32 ? b : null;
}

/** Kunci terpasang dan sah. Tanpa kunci, aspirasi tidak diterima (lebih baik daripada tersimpan polos). */
export const sandiSiap = (nilai?: string) => kunci(nilai) !== null;

const b64 = (b: Buffer) => b.toString('base64url');

export function sandikan(teks: string, nilaiKunci?: string): string {
  const k = kunci(nilaiKunci);
  if (!k) throw new Error('ASPIRASI_KUNCI belum dipasang atau bukan 32 byte base64.');
  const iv = randomBytes(12);
  const c = createCipheriv(ALGORITMA, k, iv);
  const data = Buffer.concat([c.update(teks, 'utf8'), c.final()]);
  return `v1.${b64(iv)}.${b64(c.getAuthTag())}.${b64(data)}`;
}

/** Teks asli, atau `null` bila sandi rusak, diubah, atau kuncinya berbeda. */
export function bukaSandi(sandi: string, nilaiKunci?: string): string | null {
  const k = kunci(nilaiKunci);
  const m = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(sandi);
  if (!k || !m) return null;
  try {
    const d = createDecipheriv(ALGORITMA, k, Buffer.from(m[1]!, 'base64url'));
    d.setAuthTag(Buffer.from(m[2]!, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(m[3]!, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
