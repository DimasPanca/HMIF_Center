/** Pengelompokan jenis lomba untuk filter daftar (esai, karya tulis/paper, business plan, teknologi). */
import { describe, expect, it } from 'vitest';

import { KELOMPOK_LOMBA, kelompokLomba } from '../kelompok-lomba';

const l = (nama: string, bidang = '', keterangan = '') => ({ nama, bidang, keterangan });

describe('kelompokLomba', () => {
  it.each([
    [l('Golden Quill 2027 - National Essay Competition'), 'ESAI'],
    [l('Lomba Esai Nasional #3'), 'ESAI'],
    [l('LKTI Nasional 2027'), 'KARYA_TULIS'],
    [l('Call for Paper SNTI', 'Riset'), 'KARYA_TULIS'],
    [l('FUTURA X UNHAS 2027', 'Karya Tulis / Bisnis'), 'KARYA_TULIS'],
    [l('AFTECH Innovator Competition', '', 'Business plan fintech untuk mahasiswa'), 'BISNIS'],
    [l('BPC Nasional 2027'), 'BISNIS'],
    [l('ITC-TI 27 Competition', 'Pemrograman'), 'TEKNOLOGI'],
    [l('Hackathon Data 2027'), 'TEKNOLOGI'],
    [l('Kompetisi Baca Puisi Nasional', 'Sastra'), 'LAINNYA'],
  ] as const)('%o → %s', (x, k) => {
    expect(kelompokLomba(x)).toBe(k);
  });

  it('setiap kelompok punya label tampilan', () => {
    expect(KELOMPOK_LOMBA.map((k) => k.kode)).toEqual([
      'ESAI',
      'KARYA_TULIS',
      'BISNIS',
      'TEKNOLOGI',
      'LAINNYA',
    ]);
    expect(KELOMPOK_LOMBA.every((k) => k.label.length > 0)).toBe(true);
  });
});
