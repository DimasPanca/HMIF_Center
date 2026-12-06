// @vitest-environment node
import bcrypt from 'bcryptjs';
import { describe, expect, it } from 'vitest';

import { hashSandi, verifikasiPalsu, verifikasiSandi } from '../sandi';
import { buatTokenSesi, hashTokenSesi, opsiCookieSesi, tokenSesiWajar, UMUR_SESI_DETIK } from '../sesi-token';

describe('hashSandi / verifikasiSandi (ADR-078)', () => {
  it('hash scrypt berformat, bergaram (dua hash berbeda), dan cocok hanya dengan password yang benar', async () => {
    const a = await hashSandi('Rahasia123');
    const b = await hashSandi('Rahasia123');
    expect(a).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain('Rahasia123');
    expect(await verifikasiSandi('Rahasia123', a)).toEqual({ cocok: true, perluDiperbarui: false });
    expect(await verifikasiSandi('rahasia123', a)).toEqual({ cocok: false, perluDiperbarui: false });
  });

  it('hash bcrypt salinan Supabase Auth tetap berlaku dan ditandai perlu diperbarui', async () => {
    const lama = await bcrypt.hash('PasswordLama1', 4);
    expect(await verifikasiSandi('PasswordLama1', lama)).toEqual({ cocok: true, perluDiperbarui: true });
    expect((await verifikasiSandi('salah', lama)).cocok).toBe(false);
  });

  it('format tidak dikenal tidak pernah cocok', async () => {
    expect(await verifikasiSandi('apa saja', 'md5$abc')).toEqual({ cocok: false, perluDiperbarui: false });
  });

  it('verifikasi palsu berjalan tanpa melempar (penyama waktu untuk email tak terdaftar)', async () => {
    await expect(verifikasiPalsu('apa saja')).resolves.toBeUndefined();
  });
});

describe('token sesi', () => {
  it('32 byte acak base64url (43 karakter), unik', () => {
    const a = buatTokenSesi();
    expect(tokenSesiWajar(a)).toBe(true);
    expect(a).not.toBe(buatTokenSesi());
  });

  it('hash SHA-256 heksadesimal, deterministik, tidak memuat tokennya', async () => {
    const t = buatTokenSesi();
    const h = await hashTokenSesi(t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashTokenSesi(t)).toBe(h);
    expect(h).not.toContain(t);
  });

  it('token berbentuk aneh tidak ditanyakan ke database', () => {
    for (const t of [undefined, null, '', 'pendek', 'x'.repeat(44), `${'a'.repeat(42)}!`]) expect(tokenSesiWajar(t)).toBe(false);
  });

  it('cookie httpOnly, SameSite=Lax, Secure hanya di produksi, umur 7 hari', () => {
    expect(opsiCookieSesi(true)).toMatchObject({ httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: UMUR_SESI_DETIK });
    expect(opsiCookieSesi(false).secure).toBe(false);
    expect(UMUR_SESI_DETIK).toBe(7 * 24 * 3600);
  });
});
