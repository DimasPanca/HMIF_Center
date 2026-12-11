import { describe, expect, it } from 'vitest';

import { AMBANG_AUDIO_SELALU, hasilTarik, rencanaTarik, urutanGrid } from '../aturan';
import type { PesertaRapat } from '../skema';

function orang(i: number, ubah: Partial<PesertaRapat> = {}): PesertaRapat {
  const id = `p${String(i).padStart(2, '0')}`;
  return {
    id,
    nama: `Peserta ${i}`,
    peran: 'PESERTA',
    tamu: false,
    status: 'MASUK',
    mic: true,
    kamera: true,
    layar: false,
    tangan_pada: null,
    sesi_sfu: `sesi-${id}`,
    trek: [
      { nama: 'audio', jenis: 'audio' },
      { nama: 'video', jenis: 'video', rid: ['h', 'l'] },
    ],
    dibisukan_pada: null,
    catat_didukung: true,
    ...ubah,
  };
}

const SAYA = 'p00';
const video = (r: ReturnType<typeof rencanaTarik>) => r.tarik.filter((t) => t.nama === 'video');
const audio = (r: ReturnType<typeof rencanaTarik>) => r.tarik.filter((t) => t.nama === 'audio');

describe('urutanGrid', () => {
  it('yang berbagi layar lebih dulu, lalu diri sendiri, lalu urutan semula; hanya peserta MASUK', () => {
    const p = [orang(1), orang(0), orang(2, { layar: true }), orang(3, { status: 'LOBI' })];
    expect(urutanGrid(p, SAYA).map((x) => x.id)).toEqual(['p02', 'p00', 'p01']);
  });
});

describe('rencanaTarik', () => {
  // Diri sendiri + 20 peserta lain = 21 ubin: halaman 1 berisi saya + 15 orang, halaman 2 berisi 5 orang.
  const semua = [orang(0), ...Array.from({ length: 20 }, (_, i) => orang(i + 1))];

  it('halaman 1: video lapis l untuk peserta di halaman itu, audio semua yang mic-nya menyala', () => {
    const r = rencanaTarik({ saya: SAYA, peserta: semua, halaman: 1, sorot: null, sudah: [] });
    expect(video(r)).toHaveLength(15);
    expect(video(r).every((t) => t.rid === 'l')).toBe(true);
    expect(audio(r)).toHaveLength(20);
    expect(r.tarik.some((t) => t.sesi === 'sesi-p00')).toBe(false);
    expect(r.lepas).toEqual([]);
  });

  it('pindah ke halaman 2: video halaman 1 dilepas, audio tetap', () => {
    const h1 = rencanaTarik({ saya: SAYA, peserta: semua, halaman: 1, sorot: null, sudah: [] });
    const sudah = h1.tarik.map((t) => `${t.sesi}/${t.nama}`);
    const r = rencanaTarik({ saya: SAYA, peserta: semua, halaman: 2, sorot: null, sudah });
    expect(video(r)).toHaveLength(5);
    expect(r.lepas).toHaveLength(15);
    expect(r.lepas.every((k) => k.endsWith('/video'))).toBe(true);
  });

  it('layar dan peserta yang disorot ditarik lapis h; rapat kecil tetap menarik audio yang sedang bisu', () => {
    const p = [
      orang(0),
      orang(1, { layar: true, trek: [{ nama: 'layar', jenis: 'layar' }, { nama: 'video', jenis: 'video', rid: ['h', 'l'] }] }),
      orang(2, { mic: false }),
    ];
    const r = rencanaTarik({ saya: SAYA, peserta: p, halaman: 1, sorot: 'p02', sudah: [] });
    // Layar terbit tanpa simulcast (selalu resolusi penuh), jadi ditarik tanpa rid.
    expect(r.tarik).toContainEqual({ sesi: 'sesi-p01', nama: 'layar' });
    expect(r.tarik).toContainEqual({ sesi: 'sesi-p02', nama: 'video', rid: 'h' });
    // Mic mati = trek senyap; tetap ditarik supaya suaranya langsung masuk begitu mic dinyalakan.
    expect(r.tarik).toContainEqual({ sesi: 'sesi-p02', nama: 'audio' });
  });

  it('rapat besar (> AMBANG_AUDIO_SELALU): audio yang mic-nya mati tidak ditarik', () => {
    const p = [orang(0), ...Array.from({ length: AMBANG_AUDIO_SELALU }, (_, i) => orang(i + 1, { mic: i % 2 === 0 }))];
    const r = rencanaTarik({ saya: SAYA, peserta: p, halaman: 1, sorot: null, sudah: [] });
    expect(audio(r)).toHaveLength(AMBANG_AUDIO_SELALU / 2);
  });

  it('mic dinyalakan di rapat kecil: tidak ada tarik atau lepas baru (audio sudah tersambung)', () => {
    const bisu = [orang(0), orang(1, { mic: false })];
    const awal = rencanaTarik({ saya: SAYA, peserta: bisu, halaman: 1, sorot: null, sudah: [] });
    const sudah = awal.tarik.map((t) => `${t.sesi}/${t.nama}`);
    const nyala = rencanaTarik({ saya: SAYA, peserta: [orang(0), orang(1, { mic: true })], halaman: 1, sorot: null, sudah });
    expect(nyala.tarik.map((t) => `${t.sesi}/${t.nama}`).filter((k) => !sudah.includes(k))).toEqual([]);
    expect(nyala.lepas).toEqual([]);
  });

  it('trek tanpa simulcast ditarik tanpa rid; peserta LOBI/KELUAR atau tanpa sesi tidak ditarik', () => {
    const p = [
      orang(0),
      orang(1, { trek: [{ nama: 'audio', jenis: 'audio' }, { nama: 'video', jenis: 'video' }] }),
      orang(2, { status: 'LOBI' }),
      orang(3, { status: 'KELUAR' }),
      orang(4, { sesi_sfu: null }),
    ];
    const r = rencanaTarik({ saya: SAYA, peserta: p, halaman: 1, sorot: null, sudah: ['sesi-p03/audio'] });
    expect(r.tarik).toEqual([
      { sesi: 'sesi-p01', nama: 'audio' },
      { sesi: 'sesi-p01', nama: 'video' },
    ]);
    expect(r.lepas).toEqual(['sesi-p03/audio']);
  });

  it('kamera mati: video tidak ditarik walau treknya masih terdaftar', () => {
    const r = rencanaTarik({ saya: SAYA, peserta: [orang(0), orang(1, { kamera: false })], halaman: 1, sorot: null, sudah: [] });
    expect(video(r)).toEqual([]);
  });
});

describe('hasilTarik', () => {
  it('trek dengan errorCode Cloudflare dianggap gagal (dicoba lagi), bukan dipetakan ke mid', () => {
    const diminta = [
      { sesi: 's1', nama: 'video' },
      { sesi: 's2', nama: 'audio' },
    ];
    const r = hasilTarik(diminta, [
      { mid: '3', sessionId: 's1', trackName: 'video' },
      { mid: '4', sessionId: 's2', trackName: 'audio', errorCode: 'not_found', errorDescription: 'Track not found' },
    ]);
    expect(r.peta).toEqual([['3', 's1/video']]);
    expect(r.gagal).toEqual(['s2/audio']);
  });

  it('trek yang tidak dijawab sama sekali juga gagal', () => {
    const r = hasilTarik([{ sesi: 's1', nama: 'video' }], []);
    expect(r).toEqual({ peta: [], gagal: ['s1/video'] });
  });
});
