import { describe, expect, it } from 'vitest';

import { SkemaKirimPrestasi, SkemaPrestasi, tingkatDari, uraiTabelPrestasi } from '../prestasi/murni';

const isian = {
  nama: 'Rina Putri',
  nim: '3337230011',
  jurusan: 'Informatika',
  tingkat: 'NASIONAL',
  nama_prestasi: 'Juara 1 UI/UX Design',
  nama_kegiatan: 'Gemastik XIX 2026',
  penyelenggara: 'Puspresnas',
  peringkat: 'Juara 1',
  pembimbing: '',
  url_penyelenggara: '',
  tema: '',
  kontak: '081234567890',
};

describe('SkemaKirimPrestasi', () => {
  it('menerima isian lengkap; tautan kosong jadi null', () => {
    const p = SkemaKirimPrestasi.safeParse(isian);
    expect(p.success && p.data.url_penyelenggara).toBe(null);
  });
  it('form publik mewajibkan nomor WA, impor tidak', () => {
    expect(SkemaKirimPrestasi.safeParse({ ...isian, kontak: '' }).success).toBe(false);
    expect(SkemaPrestasi.safeParse({ ...isian, kontak: '' }).success).toBe(true);
  });
  it('menolak NIM bukan angka dan tautan tanpa http', () => {
    expect(SkemaKirimPrestasi.safeParse({ ...isian, nim: '33A7' }).success).toBe(false);
    expect(SkemaKirimPrestasi.safeParse({ ...isian, url_penyelenggara: 'gemastik.id' }).success).toBe(false);
  });
});

describe('tingkatDari', () => {
  it.each([
    ['Internasional', 'INTERNASIONAL'],
    ['NASIONAL', 'NASIONAL'],
    ['Universitas', 'UNIVERSITAS'],
    ['Kampus', 'UNIVERSITAS'],
    ['Provinsi', null],
  ])('%s → %s', (t, harap) => expect(tingkatDari(t)).toBe(harap));
});

describe('uraiTabelPrestasi', () => {
  it('menemukan baris judul, memetakan kolom longgar, dan melaporkan baris yang dilewati', () => {
    const u = uraiTabelPrestasi([
      ['Daftar Mahasiswa Berprestasi'],
      [],
      ['No', 'Nama', 'NIM', 'Jurusan', 'Tingkat Prestasi', 'Nama Prestasi', 'Nama Kegiatan', 'Penyelenggara', 'Peringkat', 'No Tlp/WA'],
      ['1', 'Rina Putri', '3337230011', 'Informatika', 'Nasional', 'Juara 1 UI/UX', 'Gemastik 2026', 'Puspresnas', 'Juara 1', '0812 3456 7890'],
      ['2', 'Budi', '33372300', '', 'Universitas', 'Juara 2 Debat', '', '', '', ''],
      ['3', 'Tanpa Tingkat', '3337230013', 'Informatika', 'Provinsi', 'Juara 3', 'Lomba X', 'Dinas', '', ''],
      ['', '', '', '', '', '', '', '', '', ''],
    ]);
    expect(u.sah.map((s) => [s.baris, s.isian.nama, s.isian.tingkat, s.isian.nama_kegiatan, s.isian.jurusan])).toEqual([
      [4, 'Rina Putri', 'NASIONAL', 'Gemastik 2026', 'Informatika'],
      [5, 'Budi', 'UNIVERSITAS', 'Juara 2 Debat', 'Informatika'],
    ]);
    expect(u.dilewati).toEqual([{ baris: 6, alasan: 'Pilih tingkat prestasi.' }]);
  });
  it('tanpa kolom wajib → satu alasan yang jelas', () => {
    expect(uraiTabelPrestasi([['A', 'B']]).dilewati[0]!.alasan).toMatch(/NAMA, NIM, dan NAMA PRESTASI/);
  });
});
