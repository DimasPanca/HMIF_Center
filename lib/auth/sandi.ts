/**
 * Hash dan verifikasi password (ADR-078). SERVER-ONLY.
 *
 * Hash baru: scrypt bawaan Node (`crypto.scrypt`, N=16384, r=8, p=1, garam 16 byte, kunci 64 byte), format
 * `scrypt$N$r$p$<garam b64>$<hash b64>`. Hash lama hasil salinan Supabase Auth berformat bcrypt ($2a$/$2b$)
 * tetap bisa diverifikasi (`bcryptjs`), lalu diganti scrypt saat login berhasil (`perluDiperbarui`).
 *
 * Perbandingan memakai `timingSafeEqual`. Untuk email yang tidak terdaftar, pemanggil tetap menjalankan
 * `verifikasiPalsu()` supaya lama proses tidak membedakan "email tidak ada" dari "password salah".
 */

import { randomBytes, scrypt as scryptCb, timingSafeEqual, type BinaryLike, type ScryptOptions } from 'node:crypto';

import bcrypt from 'bcryptjs';

if (typeof window !== 'undefined') throw new Error('lib/auth/sandi.ts adalah modul server-only.');

const N = 16384;
const R = 8;
const P = 1;
const PANJANG = 64;

function scrypt(sandi: BinaryLike, garam: BinaryLike, panjang: number, opsi: ScryptOptions): Promise<Buffer> {
  return new Promise((ok, gagal) => scryptCb(sandi, garam, panjang, opsi, (e, k) => (e ? gagal(e) : ok(k))));
}

export async function hashSandi(sandi: string): Promise<string> {
  const garam = randomBytes(16);
  const kunci = await scrypt(sandi.normalize('NFKC'), garam, PANJANG, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${garam.toString('base64')}$${kunci.toString('base64')}`;
}

export interface HasilVerifikasi {
  cocok: boolean;
  /** Hash lama (bcrypt atau parameter scrypt lama): simpan ulang dengan `hashSandi`. */
  perluDiperbarui: boolean;
}

export async function verifikasiSandi(sandi: string, hash: string): Promise<HasilVerifikasi> {
  if (/^\$2[aby]\$/.test(hash)) {
    return { cocok: await bcrypt.compare(sandi, hash), perluDiperbarui: true };
  }
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([^$]+)\$([^$]+)$/.exec(hash);
  if (!m) return { cocok: false, perluDiperbarui: false };
  const [n, r, p] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const garam = Buffer.from(m[4]!, 'base64');
  const harap = Buffer.from(m[5]!, 'base64');
  const kunci = await scrypt(sandi.normalize('NFKC'), garam, harap.length, { N: n, r, p, maxmem: 64 * 1024 * 1024 });
  const cocok = kunci.length === harap.length && timingSafeEqual(kunci, harap);
  return { cocok, perluDiperbarui: cocok && (n !== N || r !== R || p !== P) };
}

// Hash acak sekali buat, dipakai menyamakan waktu saat email tidak terdaftar.
let hashPalsu: Promise<string> | null = null;
export async function verifikasiPalsu(sandi: string): Promise<void> {
  hashPalsu ??= hashSandi(randomBytes(12).toString('hex'));
  await verifikasiSandi(sandi, await hashPalsu);
}
