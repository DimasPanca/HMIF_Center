import { describe, expect, it } from 'vitest';

import { nilaiCookieTamu, opsiCookieTamu, uraiCookieTamu } from '../cookie-tamu';

describe('cookie tamu rapat', () => {
  it('token hanya diambil untuk kode rapat yang sama', () => {
    expect(uraiCookieTamu('hmf-aaaa-aa.tok', 'hmf-aaaa-aa')).toBe('tok');
    expect(uraiCookieTamu('hmf-aaaa-aa.tok', 'hmf-bbbb-bb')).toBeNull();
  });
  it('nilai rusak atau kosong → null', () => {
    expect(uraiCookieTamu(undefined, 'hmf-aaaa-aa')).toBeNull();
    expect(uraiCookieTamu('', 'hmf-aaaa-aa')).toBeNull();
    expect(uraiCookieTamu('tanpatitik', 'hmf-aaaa-aa')).toBeNull();
    expect(uraiCookieTamu('hmf-aaaa-aa.', 'hmf-aaaa-aa')).toBeNull();
  });
  it('nilai & opsi cookie', () => {
    expect(nilaiCookieTamu('hmf-aaaa-aa', 'tok')).toBe('hmf-aaaa-aa.tok');
    expect(opsiCookieTamu(true)).toMatchObject({ httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 6 * 60 * 60 });
    expect(opsiCookieTamu(false).secure).toBe(false);
  });
});
