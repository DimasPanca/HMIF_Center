import { describe, expect, it } from 'vitest';

import { buatKodeRapat, KODE_RAPAT, REAKSI, SkemaAksi, SkemaGabungTamu, SkemaTranskrip } from '../skema';

describe('buatKodeRapat', () => {
  it('selalu cocok pola hmf-xxxx-xx', () => {
    for (let i = 0; i < 50; i++) expect(buatKodeRapat()).toMatch(KODE_RAPAT);
  });
  it('deterministik dengan sumber acak tetap', () => {
    expect(buatKodeRapat(() => 0)).toBe('hmf-aaaa-aa');
  });
});

describe('SkemaAksi', () => {
  it('menerima chat biasa', () => {
    expect(SkemaAksi.safeParse({ jenis: 'chat', teks: 'halo' }).success).toBe(true);
  });
  it('menolak chat lebih dari 1000 karakter', () => {
    expect(SkemaAksi.safeParse({ jenis: 'chat', teks: 'a'.repeat(1001) }).success).toBe(false);
  });
  it('reaksi hanya dari daftar', () => {
    expect(SkemaAksi.safeParse({ jenis: 'reaksi', emoji: REAKSI[0] }).success).toBe(true);
    expect(SkemaAksi.safeParse({ jenis: 'reaksi', emoji: '💩' }).success).toBe(false);
  });
  it('voting butuh 2–6 opsi', () => {
    const v = (n: number) => ({ jenis: 'voting_buat', pertanyaan: 'Setuju?', opsi: Array.from({ length: n }, (_, i) => `O${i}`) });
    expect(SkemaAksi.safeParse(v(1)).success).toBe(false);
    expect(SkemaAksi.safeParse(v(2)).success).toBe(true);
    expect(SkemaAksi.safeParse(v(6)).success).toBe(true);
    expect(SkemaAksi.safeParse(v(7)).success).toBe(false);
  });
  it('jenis tak dikenal ditolak', () => {
    expect(SkemaAksi.safeParse({ jenis: 'hapus_semua' }).success).toBe(false);
  });
});

describe('SkemaGabungTamu & SkemaTranskrip', () => {
  it('nama tamu 2–60 karakter setelah trim', () => {
    expect(SkemaGabungTamu.safeParse({ nama: ' A ' }).success).toBe(false);
    expect(SkemaGabungTamu.safeParse({ nama: 'Pak Andi' }).success).toBe(true);
    expect(SkemaGabungTamu.safeParse({ nama: 'x'.repeat(61) }).success).toBe(false);
  });
  it('transkrip 1–30 potongan dengan waktu ISO', () => {
    expect(SkemaTranskrip.safeParse({ potongan: [{ teks: 'halo', mulai_pada: '2026-12-10T02:00:00Z' }] }).success).toBe(true);
    expect(SkemaTranskrip.safeParse({ potongan: [] }).success).toBe(false);
    expect(SkemaTranskrip.safeParse({ potongan: [{ teks: 'halo', mulai_pada: 'kemarin' }] }).success).toBe(false);
  });
});
