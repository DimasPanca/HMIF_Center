import { describe, expect, it } from 'vitest';

import { kotaDekat, lombaDaring, peringkatLokasi } from '../wilayah';

describe('kotaDekat', () => {
  it.each([
    ['Turnamen futsal di GOR Maulana Yusuf, Serang, Banten', 'Serang'],
    ['Kantor pusat di Jakarta Selatan', 'Jakarta'],
    ['Lokasi: BSD City, Tangerang Selatan', 'Tangerang Selatan'],
    ['Diselenggarakan di Universitas Padjadjaran, Jatinangor', 'Bandung'],
    ['Lomba di Surabaya, Jawa Timur', null],
    ['Makassar', null],
  ])('%s → %s', (teks, harap) => expect(kotaDekat(teks)).toBe(harap));
});

describe('peringkatLokasi', () => {
  it('Jakarta dulu, lalu Banten, lalu Jawa Barat, lalu tidak diketahui', () => {
    expect(['Bandung', '', 'Serang', 'Jakarta'].sort((a, b) => peringkatLokasi(a) - peringkatLokasi(b))).toEqual([
      'Jakarta',
      'Serang',
      'Bandung',
      '',
    ]);
  });
});

describe('lombaDaring', () => {
  it('e-sport boleh dari mana saja', () => {
    expect(lombaDaring('Turnamen Mobile Legends Mahasiswa')).toBe(true);
    expect(lombaDaring('Kejuaraan', 'E-sport')).toBe(true);
    expect(lombaDaring('Turnamen Futsal')).toBe(false);
  });
});
