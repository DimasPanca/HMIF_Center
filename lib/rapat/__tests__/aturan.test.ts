import { describe, expect, it } from 'vitest';

import {
  aksiHost,
  buatKursor,
  halamanVideo,
  jedaCekMs,
  nomorTangan,
  perkiraanPanggilan,
  potongTautan,
  statusKuota,
  uraiKursor,
  urutanTangan,
} from '../aturan';
import type { PesertaRapat } from '../skema';

const peserta = (id: string, tangan: string | null): PesertaRapat => ({
  id,
  nama: id,
  peran: 'PESERTA',
  tamu: false,
  status: 'MASUK',
  mic: false,
  kamera: false,
  layar: false,
  tangan_pada: tangan,
  sesi_sfu: null,
  trek: [],
  dibisukan_pada: null,
  catat_didukung: true,
});

describe('jedaCekMs', () => {
  const j = (jumlahPeserta: number, tersembunyi = false, hemat = false) => jedaCekMs({ jumlahPeserta, tersembunyi, hemat });
  it('2,5 detik sampai 30 peserta, 5 detik di atasnya', () => {
    expect(j(30)).toBe(2500);
    expect(j(31)).toBe(5000);
  });
  it('8 detik bila tab tersembunyi', () => {
    expect(j(10, true)).toBe(8000);
  });
  it('dua kali lipat saat hemat', () => {
    expect(j(30, false, true)).toBe(5000);
    expect(j(31, false, true)).toBe(10000);
  });
});

describe('kuota', () => {
  it('perkiraan panggilan = detik-peserta / jeda', () => {
    expect(perkiraanPanggilan(20 * 5400, 2500)).toBe(43200);
    expect(perkiraanPanggilan(1, 2500)).toBe(1);
  });
  it('ambang hemat 300 ribu, tolak 500 ribu', () => {
    expect(statusKuota(299_999)).toBe('NORMAL');
    expect(statusKuota(300_000)).toBe('HEMAT');
    expect(statusKuota(500_000)).toBe('TOLAK');
  });
});

describe('antrean tangan', () => {
  const daftar = [peserta('a', '2026-12-10T02:00:05Z'), peserta('b', null), peserta('c', '2026-12-10T02:00:01Z')];
  it('urut menurut waktu angkat, tanpa yang tidak angkat', () => {
    expect(urutanTangan(daftar).map((p) => p.id)).toEqual(['c', 'a']);
  });
  it('nomor 1-based, null bila tidak angkat', () => {
    expect(nomorTangan(daftar, 'c')).toBe(1);
    expect(nomorTangan(daftar, 'a')).toBe(2);
    expect(nomorTangan(daftar, 'b')).toBeNull();
  });
});

describe('halamanVideo', () => {
  it('17 item → 2 halaman', () => {
    const d = Array.from({ length: 17 }, (_, i) => i);
    expect(halamanVideo(d, 1)).toEqual({ isi: d.slice(0, 16), jumlahHalaman: 2 });
    expect(halamanVideo(d, 2)).toEqual({ isi: [16], jumlahHalaman: 2 });
  });
  it('halaman di luar jangkauan dijepit', () => {
    expect(halamanVideo([1, 2], 5)).toEqual({ isi: [1, 2], jumlahHalaman: 1 });
    expect(halamanVideo([], 1)).toEqual({ isi: [], jumlahHalaman: 1 });
  });
});

describe('potongTautan', () => {
  it('memisahkan tautan http(s)', () => {
    expect(potongTautan('lihat https://a.b/c ya')).toEqual([
      { teks: 'lihat ' },
      { teks: 'https://a.b/c', url: 'https://a.b/c' },
      { teks: ' ya' },
    ]);
  });
  it('skema lain tidak dijadikan tautan', () => {
    expect(potongTautan('javascript:alert(1)')).toEqual([{ teks: 'javascript:alert(1)' }]);
  });
});

describe('kursor', () => {
  it('buat & urai', () => {
    expect(buatKursor(3, 9)).toBe('3.9');
    expect(uraiKursor('3.9')).toEqual({ revisi: 3, pesan: 9 });
  });
  it('kosong atau rusak → awal', () => {
    expect(uraiKursor(null)).toEqual({ revisi: -1, pesan: 0 });
    expect(uraiKursor('x')).toEqual({ revisi: -1, pesan: 0 });
  });
});

describe('aksiHost', () => {
  it('membedakan aksi host dan aksi peserta', () => {
    expect(aksiHost('izinkan')).toBe(true);
    expect(aksiHost('akhiri')).toBe(true);
    expect(aksiHost('chat')).toBe(false);
    expect(aksiHost('voting_pilih')).toBe(false);
  });
});
