import { describe, expect, it } from 'vitest';

import {
  bolehDipilihMentoring,
  cocokkanWisudawan,
  kunciBulan,
  kunciNama,
  uraiTempelWisudawan,
} from '../aturan';

describe('bolehDipilihMentoring (RnD, minimal H-15)', () => {
  const HARI_INI = '2026-11-15';

  it('tepat 15 hari lagi boleh', () => {
    expect(bolehDipilihMentoring('2026-11-30', HARI_INI)).toEqual({ boleh: true });
  });

  it('14 hari lagi ditolak dengan alasan yang menyebut sisa hari', () => {
    const h = bolehDipilihMentoring('2026-11-29', HARI_INI);
    expect(h.boleh).toBe(false);
    expect(h).toMatchObject({ alasan: expect.stringContaining('14 hari') });
  });

  it('tenggat lewat dan tanggal tidak sah ditolak', () => {
    expect(bolehDipilihMentoring('2026-11-08', HARI_INI)).toMatchObject({
      boleh: false,
      alasan: 'Tenggat lomba sudah lewat.',
    });
    expect(bolehDipilihMentoring('8 Nov', HARI_INI).boleh).toBe(false);
  });

  it('kunciBulan mengelompokkan pilihan per bulan', () => {
    expect(kunciBulan('2026-11-15')).toBe('2026-11');
  });
});

describe('uraiTempelWisudawan', () => {
  it('mengurai tabel yang disalin dengan tab, melewati baris judul', () => {
    const teks =
      'No\tNama Lengkap\tJenis Kelamin\tAngkatan\n1\tSIDQI NAJIHAH\tPerempuan\t2022\n2\tAHMAD FAUZI\tLaki-Laki\t2021\n';
    expect(uraiTempelWisudawan(teks)).toEqual([
      { nama: 'SIDQI NAJIHAH', jenisKelamin: 'Perempuan', angkatan: 2022 },
      { nama: 'AHMAD FAUZI', jenisKelamin: 'Laki-laki', angkatan: 2021 },
    ]);
  });

  it('menerima pemisah spasi ganda dan kolom yang hilang', () => {
    expect(uraiTempelWisudawan('  1   Budi Santoso   2020\n\nSiti Aminah')).toEqual([
      { nama: 'Budi Santoso', jenisKelamin: null, angkatan: 2020 },
      { nama: 'Siti Aminah', jenisKelamin: null, angkatan: null },
    ]);
  });

  it('tidak mengulang nama yang sama dan mengabaikan baris tanpa nama', () => {
    expect(
      uraiTempelWisudawan('1\tRina\tPerempuan\t2022\n2\trina\tPerempuan\t2022\n3\t2022'),
    ).toHaveLength(1);
  });
});

describe('cocokkanWisudawan', () => {
  const mahasiswa = [
    { nama: 'Sidqi Najihah', nim: '3337220001', tahunMasuk: 2022 },
    { nama: 'Ahmad Fauzi', nim: '3337210002', tahunMasuk: 2021 },
    { nama: 'Ahmad Fauzi', nim: '3337220003', tahunMasuk: 2022 },
  ];

  it('mencocokkan tanpa peduli huruf besar dan gelar', () => {
    expect(kunciNama('SIDQI  NAJIHAH, S.Kom.')).toBe('sidqi najihah');
    const [h] = cocokkanWisudawan(
      [{ nama: 'SIDQI NAJIHAH', jenisKelamin: 'Perempuan', angkatan: 2022 }],
      mahasiswa,
    );
    expect(h?.mahasiswa?.nim).toBe('3337220001');
  });

  it('nama kembar dibedakan oleh angkatan', () => {
    const [h] = cocokkanWisudawan(
      [{ nama: 'AHMAD FAUZI', jenisKelamin: null, angkatan: 2021 }],
      mahasiswa,
    );
    expect(h?.mahasiswa?.nim).toBe('3337210002');
  });

  it('nama kembar tanpa angkatan, angkatan berbeda, atau tidak dikenal dibiarkan untuk dicek manusia', () => {
    const hasil = cocokkanWisudawan(
      [
        { nama: 'AHMAD FAUZI', jenisKelamin: null, angkatan: null },
        { nama: 'SIDQI NAJIHAH', jenisKelamin: null, angkatan: 2019 },
        { nama: 'ORANG LAIN', jenisKelamin: null, angkatan: 2022 },
      ],
      mahasiswa,
    );
    expect(hasil.map((h) => h.mahasiswa)).toEqual([null, null, null]);
  });
});
