import { describe, expect, it } from 'vitest';

import type { OpsiTanya, Penyedia, PesanAi } from '@/lib/dhana/penyedia';

import { ekstrakLomba } from '../ekstrak-lomba';

const HARI_INI = '2026-12-09';
const JSON_AI = JSON.stringify({ nama: 'Lomba Desain Poster', tenggat: '2026-12-20', tautan: 'https://bit.ly/daftar-desain', kategori: 'Nasional' });
const POSTER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

interface Panggilan {
  sistem: string;
  pesan: PesanAi[];
  opsi?: OpsiTanya;
}

/** Penyedia tiruan: mencatat panggilan; `jawab` per panggilan. */
function tiruan(jawab: (p: Panggilan) => string | null, nama = 'tiruan') {
  const panggilan: Panggilan[] = [];
  const p: Penyedia = {
    nama,
    tersedia: () => true,
    async tanya(sistem, pesan, _s, opsi) {
      const c = { sistem, pesan, opsi };
      panggilan.push(c);
      const j = jawab(c);
      return { status: j ? 200 : 503, jawaban: j };
    },
  };
  return { p, panggilan };
}

function respons(isi: string | Buffer, jenis: string, status = 200) {
  return new Response(typeof isi === 'string' ? isi : new Uint8Array(isi), { status, headers: { 'content-type': jenis } });
}

const HTML_IG = `<meta property="og:title" content="Info Lomba on Instagram">
<meta property="og:description" content="Lomba Desain Poster, deadline 20 Des 2026">
<meta property="og:image" content="https://scontent.cdninstagram.com/p.jpg">`;

describe('ekstrakLomba (ADR-082)', () => {
  it('poster: gambar dikirim ke AI sebagai base64, draf dirapikan', async () => {
    const { p, panggilan } = tiruan(() => JSON_AI);
    const h = await ekstrakLomba({ jenis: 'AKADEMIK', hariIni: HARI_INI, poster: { mime: 'image/jpeg', data: POSTER } }, { rantai: [p] });
    expect(h).toMatchObject({ ok: true, nilai: { sumber: 'poster', penyedia: 'tiruan', draf: { nama: 'Lomba Desain Poster', tenggat: '2026-12-20' } } });
    expect(panggilan[0]!.opsi?.gambar).toEqual({ mime: 'image/jpeg', data: POSTER.toString('base64') });
    expect(panggilan[0]!.sistem).toContain('EKSTRAK_LOMBA');
  });

  it('tautan IG: caption + og:image dibaca, gambar diunduh dengan aturan yang sama', async () => {
    const dibuka: string[] = [];
    const ambil = async (url: string) => {
      dibuka.push(url);
      return url.includes('cdninstagram') ? respons(POSTER, 'image/jpeg') : respons(HTML_IG, 'text/html; charset=utf-8');
    };
    const { p, panggilan } = tiruan(() => JSON_AI);
    const h = await ekstrakLomba({ jenis: 'AKADEMIK', hariIni: HARI_INI, tautan: 'https://www.instagram.com/p/ABC/' }, { rantai: [p], ambil });
    expect(h.ok).toBe(true);
    expect(dibuka).toEqual(['https://www.instagram.com/p/ABC/', 'https://scontent.cdninstagram.com/p.jpg']);
    expect(panggilan[0]!.pesan[0]!.teks).toContain('deadline 20 Des 2026');
    expect(panggilan[0]!.opsi?.gambar?.mime).toBe('image/jpeg');
  });

  it('tautan ke host internal ditolak tanpa dibuka', async () => {
    const dibuka: string[] = [];
    const h = await ekstrakLomba(
      { jenis: 'AKADEMIK', hariIni: HARI_INI, tautan: 'http://localhost:3000/admin' },
      { rantai: [tiruan(() => JSON_AI).p], ambil: async (u) => (dibuka.push(u), respons('', 'text/html')) },
    );
    expect(h).toMatchObject({ ok: false, kode: 'VALIDASI_GAGAL' });
    expect(dibuka).toEqual([]);
  });

  it('pengalihan ke host internal dihentikan', async () => {
    const ambil = async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } });
    const h = await ekstrakLomba({ jenis: 'AKADEMIK', hariIni: HARI_INI, tautan: 'https://pendek.example/x' }, { rantai: [tiruan(() => JSON_AI).p], ambil });
    expect(h).toMatchObject({ ok: false, kode: 'SUMBER_GAGAL' });
  });

  it('halaman login IG (tanpa caption/gambar) → minta unggah tangkapan layar', async () => {
    const h = await ekstrakLomba(
      { jenis: 'AKADEMIK', hariIni: HARI_INI, tautan: 'https://www.instagram.com/p/ABC/' },
      { rantai: [tiruan(() => JSON_AI).p], ambil: async () => respons('<title>Login • Instagram</title>', 'text/html') },
    );
    expect(h).toMatchObject({ ok: false, kode: 'SUMBER_GAGAL' });
    expect(!h.ok && h.pesan).toMatch(/tangkapan layar/);
  });

  it('semua penyedia visi gagal tetapi ada caption → dicoba sekali dengan teks saja', async () => {
    const ambil = async (url: string) => (url.includes('cdninstagram') ? respons(POSTER, 'image/jpeg') : respons(HTML_IG, 'text/html'));
    const { p, panggilan } = tiruan((c) => (c.opsi?.gambar ? null : JSON_AI));
    const h = await ekstrakLomba({ jenis: 'AKADEMIK', hariIni: HARI_INI, tautan: 'https://www.instagram.com/p/ABC/' }, { rantai: [p], ambil });
    expect(h.ok).toBe(true);
    expect(panggilan.map((c) => !!c.opsi?.gambar)).toEqual([true, false]);
  });

  it('jawaban AI tidak terbaca → AI_GAGAL', async () => {
    const h = await ekstrakLomba(
      { jenis: 'AKADEMIK', hariIni: HARI_INI, poster: { mime: 'image/png', data: POSTER } },
      { rantai: [tiruan(() => 'bukan json').p] },
    );
    expect(h).toMatchObject({ ok: false, kode: 'AI_GAGAL' });
  });

  it('tanpa poster dan tanpa tautan → VALIDASI_GAGAL', async () => {
    const h = await ekstrakLomba({ jenis: 'AKADEMIK', hariIni: HARI_INI }, { rantai: [] });
    expect(h).toMatchObject({ ok: false, kode: 'VALIDASI_GAGAL' });
  });
});
