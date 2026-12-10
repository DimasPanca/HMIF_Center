import { describe, expect, it } from 'vitest';

import type { Penyedia } from '@/lib/dhana/penyedia';

import { bagiTranskrip, PENANDA_RINGKAS, rapikanRingkasan, ringkasTranskrip, type BarisTranskrip } from '../ringkas';

const baris = (n: number, panjang: number): BarisTranskrip[] =>
  Array.from({ length: n }, (_, i) => ({ nama: `Pembicara ${i + 1}`, teks: 'x'.repeat(panjang), waktu: '2026-12-10T02:00:00Z' }));

describe('bagiTranskrip', () => {
  it('3 baris × 9 000 karakter dengan batas 20 000 → 2 bagian, tiap baris utuh', () => {
    const bagian = bagiTranskrip(baris(3, 9000), 20_000);
    expect(bagian).toHaveLength(2);
    expect(bagian.every((b) => b.length <= 20_000)).toBe(true);
    expect(bagian.join('\n').match(/x{9000}/g)).toHaveLength(3);
  });
  it('transkrip kosong → tanpa bagian', () => {
    expect(bagiTranskrip([])).toEqual([]);
  });
});

describe('rapikanRingkasan', () => {
  it('mengambil JSON di dalam teks, membuang item kosong, deadline bukan tanggal → null', () => {
    const r = rapikanRingkasan(
      'ok {"ringkasan":"R","keputusan":["A",""],"action_items":[{"tugas":"T","pic_nama":"Budi","deadline":"besok"},{"tugas":"  "}]}',
    );
    expect(r).toEqual({ ringkasan: 'R', keputusan: ['A'], action_items: [{ tugas: 'T', pic_nama: 'Budi', deadline: null }] });
  });
  it('deadline YYYY-MM-DD dipertahankan; pic kosong → null', () => {
    const r = rapikanRingkasan('{"ringkasan":"R","keputusan":[],"action_items":[{"tugas":"T","pic_nama":"","deadline":"2026-12-20"}]}');
    expect(r?.action_items).toEqual([{ tugas: 'T', pic_nama: null, deadline: '2026-12-20' }]);
  });
  it('teks tanpa JSON atau tanpa ringkasan → null', () => {
    expect(rapikanRingkasan('maaf, saya tidak bisa')).toBeNull();
    expect(rapikanRingkasan('{"keputusan":[]}')).toBeNull();
  });
});

describe('ringkasTranskrip', () => {
  function tiruan() {
    const panggilan: string[] = [];
    const p: Penyedia = {
      nama: 'tiruan',
      tersedia: () => true,
      async tanya(sistem, pesan) {
        panggilan.push(sistem);
        const isi = pesan.at(-1)?.teks ?? '';
        const gabungan = isi.includes('Ringkasan bagian');
        return {
          status: 200,
          jawaban: JSON.stringify({
            ringkasan: gabungan ? 'Gabungan' : `Bagian ${panggilan.length}`,
            keputusan: gabungan ? ['Final'] : [],
            action_items: [],
          }),
        };
      },
    };
    return { p, panggilan };
  }

  it('dua bagian → tiga panggilan; hasil dari panggilan gabungan', async () => {
    const { p, panggilan } = tiruan();
    const r = await ringkasTranskrip(baris(3, 9000), { judul: 'Rapat', tanggal: '2026-12-10' }, { rantai: [p], batas: 20_000 });
    expect(panggilan).toHaveLength(3);
    expect(panggilan.every((s) => s.includes(PENANDA_RINGKAS))).toBe(true);
    expect(r).toEqual({ ok: true, nilai: { ringkasan: 'Gabungan', keputusan: ['Final'], action_items: [] }, penyedia: 'tiruan' });
  });

  it('satu bagian → satu panggilan', async () => {
    const { p, panggilan } = tiruan();
    const r = await ringkasTranskrip(baris(1, 100), { judul: 'Rapat', tanggal: '2026-12-10' }, { rantai: [p] });
    expect(panggilan).toHaveLength(1);
    expect(r.ok).toBe(true);
  });

  it('transkrip kosong atau AI gagal → ok:false dengan pesan', async () => {
    expect(await ringkasTranskrip([], { judul: 'R', tanggal: '2026-12-10' })).toMatchObject({ ok: false });
    const gagal: Penyedia = { nama: 'g', tersedia: () => true, tanya: async () => ({ status: 500, jawaban: null }) };
    expect(await ringkasTranskrip(baris(1, 10), { judul: 'R', tanggal: '2026-12-10' }, { rantai: [gagal] })).toMatchObject({ ok: false });
  });
});
