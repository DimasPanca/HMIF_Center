/**
 * Cookie tamu Rapat Daring (ADR-084): `<kode>.<token>`. Token 32 byte acak, di DB hanya hash SHA-256-nya, dan hanya
 * berlaku untuk rapat dengan kode yang sama selama rapat aktif. Modul murni.
 */
export const NAMA_COOKIE_TAMU = 'hmif_rapat_tamu';
const UMUR_DETIK = 6 * 60 * 60;

export function nilaiCookieTamu(kode: string, token: string): string {
  return `${kode}.${token}`;
}

export function uraiCookieTamu(nilai: string | undefined, kode: string): string | null {
  if (!nilai) return null;
  const i = nilai.indexOf('.');
  if (i <= 0 || i === nilai.length - 1) return null;
  return nilai.slice(0, i) === kode ? nilai.slice(i + 1) : null;
}

export function opsiCookieTamu(produksi: boolean) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: produksi, path: '/', maxAge: UMUR_DETIK };
}
