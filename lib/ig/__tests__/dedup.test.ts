/** Deduplikasi bertingkat (ADR-085, spec §6). */
import { describe, expect, it } from 'vitest';

import { edisiDari, hashCaption, kunciCaption, mirip, namaInti, normalCaption, putuskan, type CalonLomba, type LombaAda } from '../dedup';

describe('caption', () => {
  it('huruf gaya, emoji, tagar, mention, URL diabaikan', () => {
    expect(normalCaption('𝗟𝗼𝗺𝗯𝗮 UI/UX 🔥 #lomba @infolomba https://bit.ly/x')).toBe('lomba ui/ux');
    expect(hashCaption('𝗟𝗼𝗺𝗯𝗮 UI/UX 🔥 #lomba @infolomba')).toBe(hashCaption('lomba   ui/ux'));
    expect(hashCaption('lomba a')).not.toBe(hashCaption('lomba b'));
    expect(hashCaption('lomba a')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('kunci lomba', () => {
  it('nama inti tanpa tahun, edisi, dan kata umum', () => {
    expect(namaInti('National Business Plan Competition 2026')).toBe(namaInti('Business Plan Competition'));
    expect(namaInti('Lomba Gemastik ke-19 Tingkat Nasional')).toBe('gemastik');
    expect(namaInti('HOLOGY 8.0')).toBe('hology');
  });

  it('edisi: tahun atau urutan, bertipe', () => {
    expect(edisiDari('Gemastik ke-19')).toBe('ke-19');
    expect(edisiDari('The 5th ICPC')).toBe('ke-5');
    expect(edisiDari('Hology 8.0')).toBe('ke-8');
    expect(edisiDari('ICPC 2027')).toBe('2027');
    expect(edisiDari('Data Slayer III')).toBe('ke-3');
    expect(edisiDari('Lomba UI UX')).toBeNull();
    expect(edisiDari('', 'Poster: Gemastik 2026')).toBe('2026');
  });

  it('kemiripan trigram', () => {
    expect(mirip('gemastik', 'gemastik')).toBe(1);
    expect(mirip('business plan', 'businessplan')).toBeGreaterThan(0.6);
    expect(mirip('gemastik', 'hology')).toBeLessThan(0.2);
    expect(mirip('', '')).toBe(0);
  });
});

const lama = (o: Partial<LombaAda> = {}): LombaAda => ({
  id: 'L1', nama: 'Gemastik 2026', penyelenggara: 'Puspresnas', edisi: '2026', buka_daftar: null,
  tenggat: '2026-12-10', status: 'KANDIDAT_AI', kosong: [], ...o,
});
const calon = (o: Partial<CalonLomba> = {}): CalonLomba => ({
  nama: 'GEMASTIK 2026', penyelenggara: 'Puspresnas', edisi: '2026', buka_daftar: null, tenggat: '2026-12-10', detail: {}, ...o,
});

describe('kunciCaption (review C-1)', () => {
  it('caption kosong setelah dinormalkan atau terlalu pendek: tanpa kunci', () => {
    expect(kunciCaption('#lomba #infolomba 🏆 @hmif')).toBe('');
    expect(kunciCaption('Link di bio! #lomba')).toBe('');
    expect(kunciCaption('')).toBe('');
  });
  it('caption panjang: kunci = hashCaption', () => {
    const c = 'Lomba UI/UX Nasional 2026 oleh Universitas X, daftar sebelum 20 Desember di bit.ly/daftar';
    expect(kunciCaption(c)).toBe(hashCaption(c));
  });
});

describe('putuskan', () => {
  it('sama persis → REPOST', () => {
    expect(putuskan(calon(), [lama()])).toEqual({ hasil: 'REPOST', lombaId: 'L1', isi: [] });
  });
  it('tenggat lebih lambat → PERPANJANG', () => {
    expect(putuskan(calon({ tenggat: '2026-12-20' }), [lama()])).toEqual({ hasil: 'PERPANJANG', lombaId: 'L1', isi: ['tenggat'] });
  });
  it('tenggat lebih awal → REPOST (tidak memundurkan)', () => {
    expect(putuskan(calon({ tenggat: '2026-12-01' }), [lama()]).hasil).toBe('REPOST');
  });
  it('kolom kosong terisi → DIPERBARUI', () => {
    expect(putuskan(calon({ detail: { biaya: 'Gratis', hadiah: '' } }), [lama({ kosong: ['biaya', 'hadiah'] })])).toEqual({
      hasil: 'DIPERBARUI', lombaId: 'L1', isi: ['biaya'],
    });
  });
  it('edisi berbeda → LOMBA_BARU', () => {
    expect(putuskan(calon({ nama: 'Gemastik 2027', edisi: '2027', tenggat: '2027-12-10' }), [lama()])).toEqual({ hasil: 'LOMBA_BARU' });
  });
  it('edisi beda tipe (ke-19 vs 2026) tidak dianggap berbeda', () => {
    expect(putuskan(calon({ edisi: 'ke-19' }), [lama()]).hasil).toBe('REPOST');
  });
  it('periode pendaftaran berjarak > 120 hari → LOMBA_BARU', () => {
    expect(putuskan(calon({ edisi: null, buka_daftar: '2027-06-01', tenggat: '2027-07-01' }), [lama({ edisi: null })])).toEqual({ hasil: 'LOMBA_BARU' });
  });
  it('nama jauh berbeda → LOMBA_BARU', () => {
    expect(putuskan(calon({ nama: 'Hology 8.0', edisi: 'ke-8' }), [lama()])).toEqual({ hasil: 'LOMBA_BARU' });
  });
  it('nama agak mirip + penyelenggara mirip → cocok', () => {
    const r = putuskan(calon({ nama: 'Gemastik Pagelaran Mahasiswa TIK', edisi: null }), [lama({ nama: 'Gemastik Pagelaran Mahasiswa Nasional TIK', edisi: null })]);
    expect(r.hasil).toBe('REPOST');
  });
  it('nama sama, penyelenggara keduanya terisi dan jauh berbeda → LOMBA_BARU (review C-2)', () => {
    expect(putuskan(calon({ nama: 'National Business Plan Competition', penyelenggara: 'ITS Surabaya' }),
      [lama({ nama: 'Business Plan Competition 2026', penyelenggara: 'Universitas Indonesia', edisi: null })])).toEqual({ hasil: 'LOMBA_BARU' });
  });
  it('nama sama, penyelenggara salah satu kosong → tetap cocok', () => {
    expect(putuskan(calon({ penyelenggara: '' }), [lama()]).hasil).toBe('REPOST');
  });
  it('lomba DITOLAK diabaikan', () => {
    expect(putuskan(calon(), [lama({ status: 'DITOLAK' })])).toEqual({ hasil: 'LOMBA_BARU' });
  });
});
