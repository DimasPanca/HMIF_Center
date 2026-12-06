/**
 * Token sesi peramban (ADR-078). Modul MURNI dan aman di edge (Web Crypto, tanpa node:*), dipakai
 * middleware dan lib/auth/session.ts.
 *
 * Token = 32 byte acak (base64url) di cookie httpOnly; database hanya menyimpan SHA-256-nya (hex).
 */

export const NAMA_COOKIE_SESI = 'hmif_sesi';
/** Sesi 7 hari, diperpanjang otomatis saat pengguna aktif (PRD F-1.1). */
export const UMUR_SESI_DETIK = 7 * 24 * 60 * 60;
/** Middleware memperpanjang bila sisa umur kurang dari ini (supaya tidak menulis DB tiap permintaan). */
export const PERPANJANG_BILA_SISA_DETIK = 6 * 24 * 60 * 60;

export function buatTokenSesi(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashTokenSesi(token: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Token berbentuk wajar (base64url 43 karakter); selain itu tidak perlu ditanyakan ke database. */
export const tokenSesiWajar = (t: string | undefined | null): t is string => !!t && /^[A-Za-z0-9_-]{43}$/.test(t);

export function opsiCookieSesi(produksi: boolean) {
  return {
    httpOnly: true,
    secure: produksi,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: UMUR_SESI_DETIK,
  };
}
