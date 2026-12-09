import { describe, expect, it } from 'vitest';

import {
  KOLOM_BAWAAN,
  angkatanDariNim,
  bacaBaris,
  buatSandiAwal,
  petaKolom,
  petakanJabatan,
  rapikanNama,
} from '../impor-kabinet';
import { normalkanNomor, pisahNomor } from '../skema-kontak';

const NAMA_DEPT: Record<string, string> = { INT: 'Internal', KOMINFO: 'Komunikasi dan Informasi', RND: 'Riset and Development' };
const namaDept = (k: string) => NAMA_DEPT[k] ?? k;

describe('normalkanNomor', () => {
  it.each([
    ['0812-3456-7890', '081234567890'],
    ['+62 812-3456-7890', '081234567890'],
    ['6281234567890', '081234567890'],
    ['81234567890', '081234567890'],
    ['(021) 555 1234', '0215551234'],
    ['+65 9123 4567', '+6591234567'],
  ])('%s → %s', (masuk, keluar) => expect(normalkanNomor(masuk)).toBe(keluar));

  it.each(['', 'ibu', '123', '0812'])('menolak %j', (masuk) => expect(normalkanNomor(masuk)).toBeNull());
});

describe('pisahNomor — dua nomor darurat dalam satu isian', () => {
  it.each([
    ['081211112222 - 085733334444', ['081211112222', '085733334444']],
    ['081211112222, 085733334444', ['081211112222', '085733334444']],
    ['1). +62 812-1111-2222  ; 2). +62 857-3333-4444', ['081211112222', '085733334444']],
    ['(081211112222) (085733334444) ', ['081211112222', '085733334444']],
    ['081211112222 / 085733334444', ['081211112222', '085733334444']],
    ['0812-1111-2222', ['081211112222']],
    ['+62 812-1111-2222', ['081211112222']],
    ['081211112222 - 081211112222', ['081211112222']],
    ['tidak ada', []],
  ])('%s', (masuk, keluar) => expect(pisahNomor(masuk)).toEqual(keluar));
});

describe('rapikanNama dan angkatan', () => {
  it('menyeragamkan huruf besar dan spasi', () => {
    expect(rapikanNama('  AMELIA   NURPUSPITA DEWI ')).toBe('Amelia Nurpuspita Dewi');
    expect(rapikanNama('aqil mahtuf maulana yusup')).toBe('Aqil Mahtuf Maulana Yusup');
    expect(rapikanNama("siti nur-aini o'neil")).toBe("Siti Nur-Aini O'Neil");
  });
  it('membaca tahun masuk dari NIM', () => {
    expect(angkatanDariNim('3337240063')).toBe(2024);
    expect(angkatanDariNim('3337250107')).toBe(2025);
    expect(angkatanDariNim('12345')).toBeNull();
  });
});

describe('petakanJabatan — peran menentukan hak, jadi tidak boleh ditebak', () => {
  it('pengurus inti', () => {
    expect(petakanJabatan('Ketua Himpunan', null, namaDept)).toEqual({ role: 'KETUA', departemen: null, jabatan: 'Ketua Himpunan' });
    expect(petakanJabatan('Wakil ketua himpunan', null, namaDept).role).toBe('WAKIL');
    expect(petakanJabatan('Sekretaris Umum', null, namaDept)).toMatchObject({ role: 'SEKUM', jabatan: 'Sekretaris Umum' });
    expect(petakanJabatan('Sekretaris 1', null, namaDept)).toMatchObject({ role: 'SEKUM', jabatan: 'Sekretaris 1' });
    expect(petakanJabatan('Bendahara Umum', null, namaDept)).toMatchObject({ role: 'BENDUM', jabatan: 'Bendahara Umum' });
    expect(petakanJabatan('Bendahara 1', null, namaDept)).toMatchObject({ role: 'BENDUM', jabatan: 'Bendahara 1' });
  });
  it('departemen: ketua, anggota dengan berbagai tulisan, divisi', () => {
    expect(petakanJabatan('Ketua Departemen', 'INT', namaDept)).toEqual({ role: 'KADEPT', departemen: 'INT', jabatan: 'Ketua Departemen Internal' });
    for (const j of ['Anggota', 'anggota', 'Anggota RND', 'Anggota/Staff', 'Staff']) {
      expect(petakanJabatan(j, 'RND', namaDept)).toEqual({ role: 'ANGGOTA', departemen: 'RND', jabatan: 'Anggota Departemen Riset and Development' });
    }
    expect(petakanJabatan('Divisi Desain Grafis', 'KOMINFO', namaDept)).toEqual({
      role: 'ANGGOTA',
      departemen: 'KOMINFO',
      jabatan: 'Anggota Departemen Komunikasi dan Informasi (Divisi Desain Grafis)',
    });
  });
  it('jabatan tak dikenal dilempar', () => {
    expect(() => petakanJabatan('Ketua Departemen', null, namaDept)).toThrow(/inti tidak dikenal/);
    expect(() => petakanJabatan('Koordinator Acara', 'INT', namaDept)).toThrow(/tidak dikenal/);
    expect(() => petakanJabatan('Ketua Himpunan', 'INT', namaDept)).toThrow(/tidak dikenal/);
  });
});

describe('bacaBaris', () => {
  const kolom = petaKolom(KOLOM_BAWAAN)!;
  const sel = (o: Partial<Record<string, string>>) =>
    KOLOM_BAWAAN.map((k) => ({ 'Nama Lengkap': o.nama, NIM: o.nim, Jabatan: o.jabatan, 'Nomor WhatsApp': o.wa, 'Nomor Darurat': o.darurat, 'Nama - Hubungan Kontak Darurat': o.hub })[k] ?? '');

  it('baris lengkap → orang, tanpa alamat/tanggal lahir', () => {
    const h = bacaBaris('Internal', 3, sel({ nama: 'budi  santoso', nim: '3337240001', jabatan: 'Anggota', wa: '+62 811-1111-1111', darurat: '0812 2222 3333', hub: 'Siti - Ibu' }), kolom, 'INT', namaDept);
    expect(h).toEqual({
      sheet: 'Internal',
      baris: 3,
      nama: 'Budi Santoso',
      nim: '3337240001',
      angkatan: 2024,
      posisi: { role: 'ANGGOTA', departemen: 'INT', jabatan: 'Anggota Departemen Internal' },
      whatsapp: '081111111111',
      darurat: { nomor: '081222223333', nomor_2: null, nama_hubungan: 'Siti - Ibu' },
    });
  });
  it('NIM salah dan jabatan asing dilaporkan sebagai masalah, tidak dilempar', () => {
    expect(bacaBaris('Internal', 4, sel({ nama: 'X Y', nim: '33372', jabatan: 'Anggota' }), kolom, 'INT', namaDept)).toMatchObject({ pesan: expect.stringMatching(/NIM/) });
    expect(bacaBaris('Internal', 5, sel({ nama: 'X Y', nim: '3337240001', jabatan: 'Penasihat' }), kolom, 'INT', namaDept)).toMatchObject({ pesan: expect.stringMatching(/tidak dikenal/) });
  });
  it('judul kolom dikenali walau huruf/spasi berbeda; judul rusak → null', () => {
    expect(petaKolom(['nama lengkap', 'NIM', 'Jabatan', 'Departemen', 'x', 'y', 'Nomor  WhatsApp', 'Nomor Darurat ', 'Nama - Hubungan Kontak Darurat'])).not.toBeNull();
    expect(petaKolom(['#REF!'])).toBeNull();
  });
});

describe('buatSandiAwal', () => {
  it('memenuhi aturan password (huruf + angka, ≥ 8) dan bervariasi', () => {
    let i = 0;
    const s = buatSandiAwal((n) => i++ % n);
    expect(s).toMatch(/^[a-z]{8}\d{4}$/);
    const acak = new Set(Array.from({ length: 50 }, () => buatSandiAwal((n) => Math.floor(Math.random() * n))));
    expect(acak.size).toBeGreaterThan(45);
  });
});
