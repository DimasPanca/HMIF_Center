import { describe, expect, it } from 'vitest';

import type { Penyedia } from '@/lib/dhana/penyedia';

import { imporCaptionIg, rahasiaImporSah, SkemaImporIg, type CalonIg, type PosIg } from '../impor-ig';

const HARI_INI = '2026-12-10';

function tiruan(jawab: (teks: string) => string | null) {
  const dibaca: string[] = [];
  const p: Penyedia = {
    nama: 'tiruan',
    tersedia: () => true,
    async tanya(_s, pesan) {
      const t = pesan.at(-1)!.teks;
      dibaca.push(t);
      const j = jawab(t);
      return { status: j ? 200 : 503, jawaban: j };
    },
  };
  return { p, dibaca };
}

const pos = (kode: string, caption: string, waktu = '2026-12-08T10:00:00Z', akun = 'infolomba'): PosIg => ({ akun, kode, caption, waktu });

function gudang(adaKode: string[] = [], adaNama: string[] = []) {
  const disimpan: CalonIg[] = [];
  return {
    disimpan,
    deps: {
      sudahAda: async () => ({ kode: new Set(adaKode), nama: new Set(adaNama) }),
      simpan: async (c: CalonIg[]) => (disimpan.push(...c), c.length),
    },
  };
}

const JSON_AI = (nama: string, tenggat = '2027-01-15', tautan = 'https://bit.ly/daftar') =>
  JSON.stringify({ nama, tenggat, tautan, kategori: 'Nasional', penyelenggara: 'Univ X', keterangan: 'Hadiah Rp5 juta' });

describe('imporCaptionIg (ADR-083)', () => {
  it('caption lomba dibaca AI → kandidat dengan permalink, akun asal, dan jenis', async () => {
    const { p, dibaca } = tiruan(() => JSON_AI('Hackathon Nasional 2027'));
    const g = gudang();
    const r = await imporCaptionIg([pos('ABC123def', 'Lomba hackathon nasional! Deadline 15 Jan 2027')], HARI_INI, { ...g.deps, rantai: [p] });
    expect(r).toMatchObject({ baru: 1, bukanLomba: 0, gagalAi: [] });
    expect(dibaca[0]).toContain('Deadline 15 Jan 2027');
    expect(g.disimpan[0]).toMatchObject({
      nama: 'Hackathon Nasional 2027',
      jenis: 'AKADEMIK',
      tenggat: '2027-01-15',
      tautan: 'https://bit.ly/daftar',
      kode: 'ABC123def',
      akun: 'infolomba',
      permalink: 'https://www.instagram.com/p/ABC123def/',
    });
  });

  it('tanpa tautan daftar → permalink postingan dipakai', async () => {
    const g = gudang();
    await imporCaptionIg([pos('XYZ98765', 'Kompetisi esai mahasiswa')], HARI_INI, {
      ...g.deps,
      rantai: [tiruan(() => JSON.stringify({ nama: 'Kompetisi Esai Mahasiswa' })).p],
    });
    expect(g.disimpan[0]!.tautan).toBe('https://www.instagram.com/p/XYZ98765/');
  });

  it('caption tanpa kata kunci lomba tidak dikirim ke AI', async () => {
    const { p, dibaca } = tiruan(() => JSON_AI('x'));
    const g = gudang();
    const r = await imporCaptionIg([pos('AAAAA111', 'Selamat hari guru! Terima kasih semua')], HARI_INI, { ...g.deps, rantai: [p] });
    expect(dibaca).toEqual([]);
    expect(r).toMatchObject({ baru: 0, bukanLomba: 1 });
  });

  it('postingan yang sudah diimpor, terlalu lama, atau tenggatnya lewat dilewati', async () => {
    const { p, dibaca } = tiruan(() => JSON_AI('Olimpiade Lama', '2026-11-01'));
    const g = gudang(['SUDAH111']);
    const r = await imporCaptionIg(
      [
        pos('SUDAH111', 'Lomba A'),
        pos('LAMA2222', 'Lomba B', '2026-09-01T00:00:00Z'),
        pos('LEWAT333', 'Olimpiade sains, deadline 1 Nov'),
      ],
      HARI_INI,
      { ...g.deps, rantai: [p] },
    );
    expect(dibaca).toHaveLength(1);
    expect(r).toMatchObject({ baru: 0, dilewati: 3 });
  });

  it('nama yang sudah ada (kunci duplikat) atau ganda dalam satu kiriman tidak disimpan dua kali', async () => {
    const { p } = tiruan(() => JSON_AI('Lomba UI/UX Nasional 2027'));
    const g = gudang([], ['lomba ui ux nasional 2027']);
    const r = await imporCaptionIg([pos('DUA11111', 'Lomba UI/UX'), pos('DUA22222', 'Lomba UI/UX lagi')], HARI_INI, { ...g.deps, rantai: [p] });
    expect(g.disimpan).toEqual([]);
    expect(r.dilewati).toBe(2);
  });

  it('AI gagal → kode dilaporkan supaya skrip mencoba lagi besok', async () => {
    const g = gudang();
    const r = await imporCaptionIg([pos('GAGAL111', 'Lomba coding')], HARI_INI, { ...g.deps, rantai: [tiruan(() => null).p] });
    expect(r).toMatchObject({ baru: 0, gagalAi: ['GAGAL111'] });
  });

  it('lomba khusus siswa SD/SMP/SMA (mahasiswa:false) tidak disimpan', async () => {
    const g = gudang();
    const r = await imporCaptionIg([pos('SISWA111', 'Olimpiade matematika tingkat SMA')], HARI_INI, {
      ...g.deps,
      rantai: [tiruan(() => JSON.stringify({ nama: 'Olimpiade Matematika SMA', mahasiswa: false })).p],
    });
    expect(g.disimpan).toEqual([]);
    expect(r).toMatchObject({ baru: 0, bukanLomba: 1 });
  });

  it('lomba olahraga/e-sport → NON_AKADEMIK', async () => {
    const g = gudang();
    await imporCaptionIg([pos('FUTSAL11', 'Turnamen futsal antar kampus')], HARI_INI, {
      ...g.deps,
      rantai: [tiruan(() => JSON_AI('Turnamen Futsal Antar Kampus')).p],
    });
    expect(g.disimpan[0]!.jenis).toBe('NON_AKADEMIK');
  });
});

describe('SkemaImporIg', () => {
  it('menerima maks. 8 postingan dengan kode & akun yang sah', () => {
    expect(SkemaImporIg.safeParse({ pos: [pos('ABC123def', 'x')] }).success).toBe(true);
    expect(SkemaImporIg.safeParse({ pos: [pos('bad/kode', 'x')] }).success).toBe(false);
    expect(SkemaImporIg.safeParse({ pos: [pos('ABC123def', 'x', '2026-12-08T10:00:00Z', 'Akun Spasi')] }).success).toBe(false);
    expect(SkemaImporIg.safeParse({ pos: Array.from({ length: 9 }, (_, i) => pos(`KODE0000${i}`, 'x')) }).success).toBe(false);
  });
});

describe('rahasiaImporSah', () => {
  it('cocok persis dengan IG_IMPOR_SECRET; tanpa rahasia di server selalu menolak', () => {
    expect(rahasiaImporSah('Bearer rahasia-panjang-sekali', 'rahasia-panjang-sekali')).toBe(true);
    expect(rahasiaImporSah('Bearer salah', 'rahasia-panjang-sekali')).toBe(false);
    expect(rahasiaImporSah(null, 'rahasia-panjang-sekali')).toBe(false);
    expect(rahasiaImporSah('Bearer ', '')).toBe(false);
    expect(rahasiaImporSah('Bearer x', undefined)).toBe(false);
  });
});
