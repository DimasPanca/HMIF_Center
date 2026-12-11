/** Ekstraksi caption-dulu + visi berbasis data penting & keyakinan (ADR-085, spec §5.5). */
import { describe, expect, it } from 'vitest';

import type { OpsiTanya, Penyedia } from '@/lib/dhana/penyedia';
import { KATA_LOMBA } from '@/lib/radar/impor-ig';
import { rapikanDraf, type DrafLomba } from '@/lib/radar/urai-ekstrak';

import { ekstrakPos, gabungDraf, perluVisi } from '../ekstrak';

const HARI_INI = '2026-12-10';
const PERMALINK = 'https://www.instagram.com/p/AAA111/';
const LENGKAP = { nama: 'Lomba UI/UX Nasional', penyelenggara: 'Univ X', tenggat: '2026-12-20', tautan: 'https://bit.ly/daftar', keyakinan: 0.9, mahasiswa: true };
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function tiruan(jawab: (opsi?: OpsiTanya) => unknown) {
  const panggilan: Array<OpsiTanya | undefined> = [];
  const p: Penyedia = {
    nama: 'tiruan',
    tersedia: () => true,
    async tanya(_s, _p, _sig, opsi) {
      panggilan.push(opsi);
      const j = jawab(opsi);
      return { status: j ? 200 : 503, jawaban: j ? JSON.stringify(j) : null };
    },
  };
  return { p, panggilan };
}
const gambarOk = async () => new Response(new Uint8Array(JPG), { status: 200, headers: { 'content-type': 'image/jpeg' } });
const pos = (caption: string, gambar: string[] = []) => ({ akun: 'infolomba', waktu: '2026-12-09T03:00:00.000Z', permalink: PERMALINK, caption, gambar });

const draf = (o: Partial<Record<string, unknown>>): DrafLomba =>
  rapikanDraf(JSON.stringify({ ...LENGKAP, ...o }), { tautanAsal: PERMALINK, hariIni: HARI_INI })!;

describe('rapikanDraf kolom baru', () => {
  it('format dinormalkan; keyakinan liar → 0.5', () => {
    expect(draf({ format: 'online' }).format).toBe('ONLINE');
    expect(draf({ format: 'Hybrid' }).format).toBe('HIBRIDA');
    expect(draf({ format: 'zoom' }).format).toBe('');
    expect(draf({ keyakinan: 3 }).keyakinan).toBe(0.5);
    expect(draf({ keyakinan: undefined }).keyakinan).toBe(0.5);
    expect(draf({ biaya: ' Gratis ', buka_daftar: '2026-12-01', pelaksanaan: '1 Jan' })).toMatchObject({ biaya: 'Gratis', buka_daftar: '2026-12-01', pelaksanaan: '' });
    expect(draf({ tautan_panduan: 'contoh.id/panduan.pdf' }).tautan_panduan).toBe('https://contoh.id/panduan.pdf');
  });
});

describe('tautan terlalu panjang (review M-6)', () => {
  it('tautan > 1000 karakter dibuang, bukan memecah CHECK database', () => {
    const d = draf({ tautan_panduan: `https://x.id/${'a'.repeat(1000)}` });
    expect(d.tautan_panduan).toBe('');
  });
});

describe('kata kunci lomba diperluas', () => {
  it.each(['Call for Paper Nasional 2027', 'LKTI Nasional Mahasiswa', 'BPC 2027 dibuka!', 'Debat Bahasa Inggris tingkat nasional', 'Pitching startup mahasiswa'])(
    '%s lolos penyaring awal',
    (caption) => {
      expect(KATA_LOMBA.test(caption)).toBe(true);
    },
  );
});

describe('perluVisi', () => {
  it('data penting kosong atau keyakinan rendah', () => {
    expect(perluVisi(null, 0.7)).toBe(true);
    expect(perluVisi(draf({}), 0.7)).toBe(false);
    expect(perluVisi(draf({ tenggat: '' }), 0.7)).toBe(true);
    expect(perluVisi(draf({ penyelenggara: '' }), 0.7)).toBe(true);
    expect(perluVisi(draf({ tautan: '' }), 0.7)).toBe(true); // jatuh ke permalink IG = tautan daftar belum ada
    expect(perluVisi(draf({ keyakinan: 0.6 }), 0.7)).toBe(true);
  });
});

describe('gabungDraf', () => {
  it('isian caption dipertahankan, kosong diisi poster', () => {
    const g = gabungDraf(draf({ tenggat: '', biaya: '' }), draf({ tenggat: '2026-12-25', biaya: 'Gratis', nama: 'Nama Poster' }))!;
    expect(g).toMatchObject({ nama: 'Lomba UI/UX Nasional', tenggat: '2026-12-25', biaya: 'Gratis' });
  });
  it('tenggat bertentangan → keyakinan turun dan dicatat', () => {
    const g = gabungDraf(draf({ keyakinan: 0.9 }), draf({ tenggat: '2026-12-30', keyakinan: 0.8 }))!;
    expect(g.tenggat).toBe('2026-12-20');
    expect(g.keyakinan).toBeCloseTo(0.6);
    expect(g.catatan).toContain('Caption dan poster berbeda: tenggat');
  });
  it('salah satu null', () => {
    expect(gabungDraf(null, null)).toBeNull();
    expect(gabungDraf(null, draf({}))?.nama).toBe('Lomba UI/UX Nasional');
  });
});

describe('ekstrakPos', () => {
  it('tanpa kata kunci lomba: BUKAN_LOMBA tanpa AI', async () => {
    const t = tiruan(() => LENGKAP);
    const r = await ekstrakPos(pos('Selamat hari guru!'), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p] });
    expect(r).toEqual({ hasil: 'BUKAN_LOMBA', panggilanAi: 0, pakaiVisi: false });
    expect(t.panggilan).toHaveLength(0);
  });

  it('lomba puisi/pidato/hukum: BUKAN_LOMBA tanpa membaca poster', async () => {
    const t = tiruan(() => ({ ...LENGKAP, nama: 'Kompetisi Baca Puisi Nasional', tenggat: '' }));
    const r = await ekstrakPos(pos('Kompetisi nasional, hadiah jutaan! Info di poster', ['https://cdn.example/a.jpg']), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p], ambil: gambarOk });
    expect(r).toEqual({ hasil: 'BUKAN_LOMBA', panggilanAi: 1, pakaiVisi: false });
  });

  it('caption jelas lomba puisi: BUKAN_LOMBA tanpa AI', async () => {
    const t = tiruan(() => LENGKAP);
    const r = await ekstrakPos(pos('Sayembara Cipta Puisi Nasional, gratis'), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p] });
    expect(r).toEqual({ hasil: 'BUKAN_LOMBA', panggilanAi: 0, pakaiVisi: false });
    expect(t.panggilan).toHaveLength(0);
  });

  it('lomba non-IT (lingkungan) tetap masuk', async () => {
    const t = tiruan(() => ({ ...LENGKAP, nama: 'Smart Agriculture Essay Competition', bidang: 'Lingkungan' }));
    const r = await ekstrakPos(pos('Smart Agriculture Essay Competition'), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p] });
    expect(r).toMatchObject({ hasil: 'LOMBA', jenis: 'AKADEMIK' });
  });

  it('caption lengkap & yakin: tanpa visi', async () => {
    const t = tiruan(() => LENGKAP);
    const r = await ekstrakPos(pos('Lomba UI/UX Nasional, daftar bit.ly/daftar', ['https://cdn.example/a.jpg']), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p], ambil: gambarOk });
    expect(r).toMatchObject({ hasil: 'LOMBA', panggilanAi: 1, pakaiVisi: false, jenis: 'AKADEMIK' });
    expect(t.panggilan).toHaveLength(1);
  });

  it('tenggat kosong di caption: visi mengisinya', async () => {
    const t = tiruan((o) => (o?.gambar ? { ...LENGKAP, tenggat: '2026-12-28' } : { ...LENGKAP, tenggat: '' }));
    const r = await ekstrakPos(pos('Lomba UI/UX Nasional', ['https://cdn.example/a.jpg']), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p], ambil: gambarOk });
    expect(r).toMatchObject({ hasil: 'LOMBA', panggilanAi: 2, pakaiVisi: true });
    if (r.hasil === 'LOMBA') expect(r.draf.tenggat).toBe('2026-12-28');
    expect(t.panggilan[1]?.gambar?.mime).toBe('image/jpeg');
  });

  it('media_url kedaluwarsa (403): hasil caption dipakai', async () => {
    const t = tiruan(() => ({ ...LENGKAP, tenggat: '' }));
    const r = await ekstrakPos(pos('Lomba UI/UX Nasional', ['https://cdn.example/a.jpg']), HARI_INI, {
      sisaAi: 5, ambang: 0.7, rantai: [t.p], ambil: async () => new Response('', { status: 403 }),
    });
    expect(r).toMatchObject({ hasil: 'LOMBA', panggilanAi: 1, pakaiVisi: true });
  });

  it('anggaran AI habis: visi tidak dipanggil', async () => {
    const t = tiruan(() => ({ ...LENGKAP, tenggat: '' }));
    const r = await ekstrakPos(pos('Lomba UI/UX Nasional', ['https://cdn.example/a.jpg']), HARI_INI, { sisaAi: 1, ambang: 0.7, rantai: [t.p], ambil: gambarOk });
    expect(r).toMatchObject({ hasil: 'LOMBA', panggilanAi: 1, pakaiVisi: false });
  });

  it('khusus siswa sekolah: BUKAN_LOMBA', async () => {
    const t = tiruan(() => ({ ...LENGKAP, mahasiswa: false }));
    const r = await ekstrakPos(pos('Lomba cerdas cermat SMA'), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p] });
    expect(r.hasil).toBe('BUKAN_LOMBA');
  });

  it('semua penyedia gagal: GAGAL_AI', async () => {
    const t = tiruan(() => null);
    const r = await ekstrakPos(pos('Lomba UI/UX Nasional'), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p] });
    expect(r).toEqual({ hasil: 'GAGAL_AI', panggilanAi: 1, pakaiVisi: false });
  });

  it('kata kunci dalam huruf gaya Unicode tetap dikenali (review I-3)', async () => {
    const t = tiruan(() => LENGKAP);
    const r = await ekstrakPos(pos('𝗟𝗢𝗠𝗕𝗔 𝗨𝗜/𝗨𝗫 𝗡𝗔𝗦𝗜𝗢𝗡𝗔𝗟'), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p] });
    expect(r.hasil).toBe('LOMBA');
  });

  it('info hanya di poster dan poster tak bisa dibuka: GAGAL_POSTER, bukan BUKAN_LOMBA (review I-2)', async () => {
    const t = tiruan(() => ({ nama: '' }));
    const r = await ekstrakPos(pos('Info lomba minggu ini, cek poster!', ['https://cdn.example/a.jpg']), HARI_INI, {
      sisaAi: 5, ambang: 0.7, rantai: [t.p], ambil: async () => new Response('', { status: 403 }),
    });
    expect(r).toMatchObject({ hasil: 'GAGAL_POSTER', panggilanAi: 1, pakaiVisi: true });
  });

  it('info di poster tetapi anggaran AI habis sebelum visi: TUNDA, bukan BUKAN_LOMBA', async () => {
    const t = tiruan(() => ({ nama: '' }));
    const r = await ekstrakPos(pos('Info lomba minggu ini, cek poster!', ['https://cdn.example/a.jpg']), HARI_INI, {
      sisaAi: 1, ambang: 0.7, rantai: [t.p], ambil: gambarOk,
    });
    expect(r).toMatchObject({ hasil: 'TUNDA', panggilanAi: 1, pakaiVisi: false });
  });

  it('AI tidak menemukan nama lomba: BUKAN_LOMBA', async () => {
    const t = tiruan(() => ({ nama: '' }));
    const r = await ekstrakPos(pos('Info lomba minggu ini'), HARI_INI, { sisaAi: 5, ambang: 0.7, rantai: [t.p] });
    expect(r.hasil).toBe('BUKAN_LOMBA');
  });
});
