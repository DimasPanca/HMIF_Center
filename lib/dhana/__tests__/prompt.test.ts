import { describe, expect, it } from 'vitest';

import type { BagianGuide } from '@/lib/guide/cari';

import { instruksiSistem, pilihKonteks, RE_CARA } from '../prompt';

const alurProker: BagianGuide = {
  dokId: 'alur-01',
  dokJudul: 'Buku alur',
  id: 'alur-01',
  judul: 'Proker',
  teks: 'x'.repeat(5000) + ' proker',
};

describe('pilihKonteks — buku alur', () => {
  it('pertanyaan cara memakai satu alur UTUH di urutan pertama', () => {
    const k = pilihKonteks([], [{ peran: 'pengguna', teks: 'ajarin saya cara bikin proker step by step' }], [], [alurProker]);
    expect(k[0]?.dokId).toBe('alur-01');
    expect(k[0]?.teks.length).toBe(5007);
  });

  it('pertanyaan bukan cara tidak menyertakan alur', () => {
    const k = pilihKonteks([], [{ peran: 'pengguna', teks: 'siapa ketua himpunan' }], [], [alurProker]);
    expect(k.some((b) => b.dokId.startsWith('alur-'))).toBe(false);
  });

  it('hanya satu alur yang diambil walau banyak yang cocok', () => {
    const alurForm: BagianGuide = { ...alurProker, dokId: 'alur-02', id: 'alur-02', judul: 'Form', teks: 'cara bikin form proker' };
    const k = pilihKonteks([], [{ peran: 'pengguna', teks: 'gimana cara bikin proker' }], [], [alurProker, alurForm]);
    expect(k.filter((b) => b.dokId.startsWith('alur-')).length).toBe(1);
  });

  it('RE_CARA mengenali pertanyaan tata cara', () => {
    expect(RE_CARA.test('gimana caranya ajukan surat')).toBe(true);
    expect(RE_CARA.test('siapa ketua himpunan')).toBe(false);
  });
});

describe('instruksiSistem — gaya jawaban', () => {
  it('meminta jawaban lengkap, bukan ringkas', () => {
    const s = instruksiSistem([], 'Budi');
    expect(s).toMatch(/lengkap/);
    expect(s).not.toMatch(/ringkas/);
  });
});
