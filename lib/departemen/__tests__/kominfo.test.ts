import { describe, expect, it, vi } from 'vitest';

import {
  geserBulan,
  kejadianBulan,
  kejadianMendatang,
  selBulan,
  type HariPenting,
} from '../kominfo/kalender-murni';

vi.mock('@/lib/db/client', () => ({ db: {} }));
vi.mock('@/lib/storage', () => ({ storage: {} }));

const { uraiPalet, jenisAset } = await import('../kominfo/aset');

const h = (tanggal: string, berulang: boolean, nama: string): HariPenting => ({
  id: nama,
  tanggal,
  berulang,
  nama,
  jenis: 'TEKNOLOGI',
  catatan: '',
  sumber: '',
});

describe('kalender hari penting', () => {
  const data = [
    h('2000-11-30', true, 'Computer Security Day'),
    h('2000-02-29', true, 'Kabisat'),
    h('2027-03-10', false, 'Idulfitri 1448 H'),
    h('2000-12-25', true, 'Natal'),
  ];

  it('memproyeksikan entri berulang ke tahun diminta; entri bertanggal hanya di tahunnya', () => {
    expect(kejadianBulan(data, '2026-11').map((k) => k.pada)).toEqual(['2026-11-30']);
    expect(kejadianBulan(data, '2026-03')).toEqual([]);
    expect(kejadianBulan(data, '2027-03').map((k) => k.nama)).toEqual(['Idulfitri 1448 H']);
  });

  it('29 Februari hanya muncul di tahun kabisat', () => {
    expect(kejadianBulan(data, '2027-02')).toEqual([]);
    expect(kejadianBulan(data, '2028-02').map((k) => k.pada)).toEqual(['2028-02-29']);
  });

  it('30 hari ke depan melintasi pergantian tahun', () => {
    expect(kejadianMendatang(data, '2026-12-20', 30).map((k) => k.pada)).toEqual(['2026-12-25']);
    expect(kejadianMendatang(data, '2026-11-16', 30).map((k) => k.nama)).toEqual([
      'Computer Security Day',
    ]);
  });

  it('sel bulan dimulai Senin dan selalu kelipatan 7', () => {
    const sel = selBulan('2026-11'); // 1 November 2026 = Minggu
    expect(sel.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(sel.length % 7).toBe(0);
    expect(geserBulan('2026-12', 1)).toBe('2027-01');
    expect(geserBulan('2027-01', -1)).toBe('2026-12');
  });
});

describe('aset', () => {
  it('menguraikan palet satu warna per baris, dengan atau tanpa nama dan pagar', () => {
    expect(uraiPalet('Navy HMIF #22408f\nBiru muda: DDEFF8\nbukan warna\n#ffffff')).toEqual([
      { nama: 'Navy HMIF', hex: '#22408F' },
      { nama: 'Biru muda', hex: '#DDEFF8' },
      { nama: '', hex: '#FFFFFF' },
    ]);
  });

  it('menerima SVG bersih, menolak SVG berskrip atau berpenangan event, dan berkas asing', async () => {
    const bersih = Buffer.from(
      '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>',
    );
    expect(await jenisAset(bersih)).toBe('svg');
    expect(await jenisAset(Buffer.from('<svg><script>alert(1)</script></svg>'))).toBeNull();
    expect(await jenisAset(Buffer.from('<svg onload="alert(1)"></svg>'))).toBeNull();
    expect(await jenisAset(Buffer.from('<html><body>bukan svg</body></html>'))).toBeNull();
    const png = Buffer.from(
      '89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000A49444154789C6300010000050001',
      'hex',
    );
    expect(await jenisAset(png)).toBe('png');
  });
});
