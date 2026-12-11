/** Orkestrasi satu jalan impor Instagram (ADR-085, spec §5.3) dengan dependensi tiruan dalam memori. */
import { describe, expect, it, vi } from 'vitest';

import type { DrafLomba } from '@/lib/radar/urai-ekstrak';

import type { HasilPos, PosAntre } from '../antrean';
import type { LombaAda } from '../dedup';
import type { HasilEkstrakPos } from '../ekstrak';
import type { HasilHalaman, PakaiMeta, PosGraph } from '../graph';
import { jalankanImporIg, type DepsJalan } from '../jalan';
import { konfigIg } from '../konfig';

const SEKARANG = new Date('2026-12-10T01:00:00Z');
const K = konfigIg({ INSTAGRAM_ACCESS_TOKEN: 't', INSTAGRAM_BUSINESS_ACCOUNT_ID: '17841413248416938', IG_MAKS_AI_PER_JALAN: '10', IG_PARALEL: '1' });
const PAKAI: PakaiMeta = { persen: 5, pulihMenit: null, mentah: {} };

const pg = (kode: string, hariLalu = 1, caption = `Lomba ${kode}`): PosGraph => ({
  mediaId: `m${kode}`, kode, permalink: `https://www.instagram.com/p/${kode}/`,
  waktu: new Date(SEKARANG.getTime() - hariLalu * 86_400_000).toISOString(), caption, jenis: 'IMAGE', gambar: [],
});

const DRAF: DrafLomba = {
  nama: 'Lomba A', kategori: 'Nasional', bidang: '', penyelenggara: 'Univ', keterangan: '', tenggat: '2026-12-30', tenggat_teks: '',
  tautan: 'https://daftar.id', catatan: '', buka_daftar: '', pelaksanaan: '', pelaksanaan_teks: '', biaya: '', hadiah: '', format: '',
  lokasi: '', sasaran: '', tema: '', tautan_panduan: '', edisi: '', keyakinan: 0.9,
};

/** Antrean & status dalam memori dengan perilaku setara lib/ig/antrean.ts. */
function tiruan(akun: Array<{ username: string; pertamaSelesai?: boolean; kursorBaru?: Date | null }> = [{ username: 'infolomba', pertamaSelesai: true }]) {
  const baris = new Map<string, PosAntre & { status: string; hasil?: HasilPos; lombaId?: string | null }>();
  let kunci = false;
  const jejak: string[] = [];
  const antrean = {
    ambilKunci: vi.fn(async () => (kunci ? false : (kunci = true))),
    lepasKunci: vi.fn(async () => { kunci = false; }),
    bacaStatus: vi.fn(async () => ({
      berjalanSejak: null, jalanTerakhir: null, ambilTerakhirOk: null, jedaSampai: null as Date | null, pakaiMeta: null,
      token: { sah: true, abadi: true, berlakuSampai: null, aksesDataSampai: null, diperiksaPada: SEKARANG, galat: null },
    })),
    simpanStatusToken: vi.fn(async () => undefined),
    tandaiTokenRusak: vi.fn(async () => undefined),
    simpanPakaiMeta: vi.fn(async () => undefined),
    setJeda: vi.fn(async () => undefined),
    catatPemakaian: vi.fn(async () => undefined),
    akunAktif: vi.fn(async () => akun.map((a) => ({ username: a.username, kursorBaru: a.kursorBaru ?? null, pertamaSelesai: a.pertamaSelesai ?? false }))),
    tandaiAkun: vi.fn(async (u: string, h: { ok: boolean }) => { jejak.push(`${u}:${h.ok ? 'ok' : 'galat'}`); }),
    sisipkanPos: vi.fn(async (a: string, pos: readonly PosGraph[]) => {
      let n = 0;
      for (const p of pos) if (!baris.has(p.kode)) {
        n++;
        baris.set(p.kode, { kode: p.kode, mediaId: p.mediaId, akun: a, permalink: p.permalink, waktu: p.waktu, caption: p.caption, jenis: p.jenis, gambar: p.gambar, hashCaption: `h:${p.caption}`, percobaan: 0, status: 'ANTRE' });
      }
      return n;
    }),
    pulihkanBasi: vi.fn(async () => 0),
    kedaluwarsakan: vi.fn(async () => 0),
    hitungAntrean: vi.fn(async () => ({ antre: [...baris.values()].filter((b) => b.status === 'ANTRE').length, diproses: 0, gagal: 0, selesai7: {} })),
    klaimBerikut: vi.fn(async (terbaruDulu: boolean, kecuali: readonly string[] = []) => {
      const antre = [...baris.values()].filter((b) => b.status === 'ANTRE' && !kecuali.includes(b.kode)).sort((x, y) => (terbaruDulu ? y.waktu.localeCompare(x.waktu) : x.waktu.localeCompare(y.waktu)));
      const b = antre[0];
      if (!b) return null;
      b.status = 'DIPROSES';
      b.percobaan++;
      return { ...b };
    }),
    selesaikan: vi.fn(async (kode: string, hasil: HasilPos, lombaId: string | null) => { Object.assign(baris.get(kode)!, { status: 'SELESAI', hasil, lombaId }); }),
    gagalkan: vi.fn(async (kode: string, _g: string, permanen = false) => { const b = baris.get(kode)!; b.status = permanen || b.percobaan >= 3 ? 'GAGAL' : 'ANTRE'; }),
    kembarHash: vi.fn(async (hash: string, kecuali: string) => {
      const b = [...baris.values()].find((x) => x.status === 'SELESAI' && x.hashCaption === hash && x.kode !== kecuali);
      return b ? { kode: b.kode, lombaId: b.lombaId ?? null, hasil: b.hasil ?? null } : null;
    }),
  };
  const ada: LombaAda[] = [];
  const lomba = {
    muat: vi.fn(async () => ({ periodeId: 'P1', ada })),
    simpan: vi.fn(async (_p: string, kep: { hasil: string; lombaId?: string }) => (kep.hasil === 'LOMBA_BARU' ? `L${ada.length + 1}` : kep.lombaId ?? null)),
  };
  return { antrean, lomba, baris, jejak, ada };
}

function deps(t: ReturnType<typeof tiruan>, o: Partial<DepsJalan> = {}): Partial<DepsJalan> {
  return {
    konfig: K,
    sekarang: () => SEKARANG,
    hariIni: () => '2026-12-10',
    periksaToken: vi.fn(async () => null),
    ambilHalaman: vi.fn(async (): Promise<HasilHalaman> => ({ ok: true, pos: [], setelah: null, pakai: PAKAI })),
    ekstrakPos: vi.fn(async (): Promise<HasilEkstrakPos> => ({ hasil: 'LOMBA', draf: DRAF, jenis: 'AKADEMIK', panggilanAi: 1, pakaiVisi: false })),
    antrean: t.antrean as unknown as DepsJalan['antrean'],
    lomba: t.lomba as unknown as DepsJalan['lomba'],
    ...o,
  };
}

describe('jalankanImporIg', () => {
  it('belum disiapkan: tidak memanggil apa pun', async () => {
    const t = tiruan();
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { konfig: konfigIg({}) }));
    expect(r.dilewati).toBe('BELUM_DISIAPKAN');
    expect(t.antrean.ambilKunci).not.toHaveBeenCalled();
  });

  it('kunci dipegang jalan lain: SEDANG_BERJALAN', async () => {
    const t = tiruan();
    await t.antrean.ambilKunci();
    const r = await jalankanImporIg({ pemicu: 'tombol' }, deps(t));
    expect(r.dilewati).toBe('SEDANG_BERJALAN');
    expect(t.antrean.lepasKunci).not.toHaveBeenCalled();
  });

  it('ambil → antre → proses → simpan; kunci dilepas', async () => {
    const t = tiruan();
    const d = deps(t, { ambilHalaman: vi.fn(async () => ({ ok: true as const, pos: [pg('A1'), pg('A2', 2, 'Halo semua')], setelah: null, pakai: PAKAI })) });
    d.ekstrakPos = vi.fn(async (p: { caption: string }): Promise<HasilEkstrakPos> =>
      p.caption.startsWith('Lomba') ? { hasil: 'LOMBA', draf: DRAF, jenis: 'AKADEMIK', panggilanAi: 1, pakaiVisi: false } : { hasil: 'BUKAN_LOMBA', panggilanAi: 0, pakaiVisi: false });
    const r = await jalankanImporIg({ pemicu: 'cron' }, d);
    expect(r.akun).toEqual([{ username: 'infolomba', diambil: 2, masuk: 2 }]);
    expect(r.diproses).toMatchObject({ LOMBA_BARU: 1, BUKAN_LOMBA: 1 });
    expect(t.baris.get('A1')).toMatchObject({ status: 'SELESAI', hasil: 'LOMBA_BARU', lombaId: 'L1' });
    expect(t.antrean.lepasKunci).toHaveBeenCalledOnce();
    expect(t.antrean.catatPemakaian).toHaveBeenCalledWith('2026-12-10', expect.objectContaining({ meta: 1, ai: 1 }));
  });

  it('akun pertama bukan Business: akun kedua tetap diambil', async () => {
    const t = tiruan([{ username: 'pribadi', pertamaSelesai: true }, { username: 'infolomba', pertamaSelesai: true }]);
    const ambil = vi.fn(async (_k: unknown, u: string): Promise<HasilHalaman> =>
      u === 'pribadi' ? { ok: false, golongan: 'AKUN', pesan: 'Meta 110', pakai: PAKAI } : { ok: true, pos: [pg('B1')], setelah: null, pakai: PAKAI });
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ambilHalaman: ambil as unknown as DepsJalan['ambilHalaman'] }));
    expect(ambil).toHaveBeenCalledTimes(2);
    expect(t.jejak).toEqual(['pribadi:galat', 'infolomba:ok']);
    expect(r.akun[0]).toMatchObject({ username: 'pribadi', galat: 'Meta 110' });
  });

  it('pembatasan Meta: jeda, akun berikutnya tidak diambil, proses tetap jalan', async () => {
    const t = tiruan([{ username: 'a', pertamaSelesai: true }, { username: 'b', pertamaSelesai: true }]);
    await t.antrean.sisipkanPos('x', [pg('LAMA1')]);
    const ambil = vi.fn(async (): Promise<HasilHalaman> => ({ ok: false, golongan: 'BATAS', pesan: 'Meta 4', pakai: { persen: 100, pulihMenit: 30, mentah: {} } }));
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ambilHalaman: ambil }));
    expect(ambil).toHaveBeenCalledTimes(1);
    expect(t.antrean.setJeda).toHaveBeenCalledWith(new Date(SEKARANG.getTime() + 30 * 60_000));
    expect(r.diproses.LOMBA_BARU).toBe(1);
  });

  it('pemakaian di atas ambang: berhenti mengambil akun berikutnya', async () => {
    const t = tiruan([{ username: 'a', pertamaSelesai: true }, { username: 'b', pertamaSelesai: true }]);
    const ambil = vi.fn(async (): Promise<HasilHalaman> => ({ ok: true, pos: [pg('C1')], setelah: null, pakai: { persen: 85, pulihMenit: null, mentah: {} } }));
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ambilHalaman: ambil }));
    expect(ambil).toHaveBeenCalledTimes(1);
    expect(t.antrean.setJeda).toHaveBeenCalledWith(new Date(SEKARANG.getTime() + 60 * 60_000));
    expect(r.pakaiMeta).toBe(85);
  });

  it('token mati (190): ditandai rusak, antrean tetap diproses', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', [pg('T1')]);
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ambilHalaman: vi.fn(async (): Promise<HasilHalaman> => ({ ok: false, golongan: 'TOKEN', pesan: 'Meta 190', pakai: null })) }));
    expect(t.antrean.tandaiTokenRusak).toHaveBeenCalledWith('Meta 190');
    expect(r.diproses.LOMBA_BARU).toBe(1);
  });

  it('pemeriksaan token tidak sah: tahap ambil dilewati', async () => {
    const t = tiruan();
    t.antrean.bacaStatus.mockResolvedValueOnce({ ...(await t.antrean.bacaStatus()), token: { sah: null, abadi: null, berlakuSampai: null, aksesDataSampai: null, diperiksaPada: null, galat: null } } as never);
    const ambil = vi.fn();
    await jalankanImporIg({ pemicu: 'cron' }, deps(t, {
      ambilHalaman: ambil,
      periksaToken: vi.fn(async () => ({ sah: false, abadi: false, berlakuSampai: null, aksesDataSampai: null, galat: 'expired' })),
    }));
    expect(t.antrean.simpanStatusToken).toHaveBeenCalled();
    expect(ambil).not.toHaveBeenCalled();
  });

  it('anggaran AI habis: sisa postingan tetap ANTRE', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', ['D1', 'D2', 'D3', 'D4', 'D5'].map((k, i) => pg(k, i + 1)));
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { konfig: { ...K, maksAi: 2 } }));
    expect(r.ai).toBe(2);
    expect([...t.baris.values()].filter((b) => b.status === 'ANTRE')).toHaveLength(3);
  });

  it('antrean > 2× anggaran: terbaru dulu', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', ['E1', 'E2', 'E3', 'E4', 'E5'].map((k, i) => pg(k, i + 1)));
    await jalankanImporIg({ pemicu: 'cron' }, deps(t, { konfig: { ...K, maksAi: 2 } }));
    expect(t.antrean.klaimBerikut).toHaveBeenCalledWith(true, expect.any(Array));
    expect(t.baris.get('E1')!.status).toBe('SELESAI');
  });

  it('batas waktu: berhenti mengklaim', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', [pg('W1'), pg('W2', 2)]);
    let n = 0;
    const r = await jalankanImporIg({ pemicu: 'cron', batasDetik: 60 }, deps(t, { sekarang: () => new Date(SEKARANG.getTime() + (n++ < 4 ? 0 : 120_000)) }));
    expect(Object.values(r.diproses).reduce((a, b) => a + b, 0)).toBeLessThan(2);
  });

  it('sisa waktu < 60 dtk: postingan berikutnya tidak dimulai (review I-1)', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', [pg('Y1')]);
    let pertama = true;
    const jam = () => { const d = new Date(SEKARANG.getTime() + (pertama ? 0 : 45_000)); pertama = false; return d; };
    await jalankanImporIg({ pemicu: 'cron', batasDetik: 100 }, deps(t, { sekarang: jam }));
    expect(t.antrean.klaimBerikut).not.toHaveBeenCalled();
  });

  it('poster tak bisa dibuka: postingan langsung GAGAL, proses berlanjut (review I-2)', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', [pg('G1', 2), pg('G2', 1)]);
    const ekstrak = vi.fn()
      .mockResolvedValueOnce({ hasil: 'GAGAL_POSTER', panggilanAi: 1, pakaiVisi: true })
      .mockResolvedValueOnce({ hasil: 'LOMBA', draf: DRAF, jenis: 'AKADEMIK', panggilanAi: 1, pakaiVisi: false });
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ekstrakPos: ekstrak }));
    expect(r.diproses).toMatchObject({ GAGAL: 1, LOMBA_BARU: 1 });
    expect(t.baris.get('G1')!.status).toBe('GAGAL');
    expect(t.antrean.gagalkan).toHaveBeenCalledWith('G1', expect.stringContaining('Poster'), true);
  });

  it('TUNDA: postingan kembali ke antrean untuk jalan berikutnya', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', [pg('T9')]);
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ekstrakPos: vi.fn(async (): Promise<HasilEkstrakPos> => ({ hasil: 'TUNDA', panggilanAi: 1, pakaiVisi: false })) }));
    expect(t.baris.get('T9')!.status).toBe('ANTRE');
    expect(t.antrean.gagalkan).toHaveBeenCalledWith('T9', expect.stringContaining('anggaran'));
    expect(r.diproses.BUKAN_LOMBA).toBeUndefined();
  });

  it('caption kembar postingan yang sudah selesai: REPOST tanpa AI', async () => {
    const t = tiruan();
    const ekstrak = vi.fn(async (): Promise<HasilEkstrakPos> => ({ hasil: 'LOMBA', draf: DRAF, jenis: 'AKADEMIK', panggilanAi: 1, pakaiVisi: false }));
    await t.antrean.sisipkanPos('a', [pg('R1', 2, 'Lomba sama')]);
    await t.antrean.sisipkanPos('b', [pg('R2', 1, 'Lomba sama')]);
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ekstrakPos: ekstrak }));
    expect(ekstrak).toHaveBeenCalledTimes(1);
    expect(r.diproses).toMatchObject({ LOMBA_BARU: 1, REPOST: 1 });
    expect(t.baris.get('R2')).toMatchObject({ hasil: 'REPOST', lombaId: 'L1' });
  });

  it('tenggat lewat: TENGGAT_LEWAT, tidak disimpan', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', [pg('L1')]);
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ekstrakPos: vi.fn(async (): Promise<HasilEkstrakPos> => ({ hasil: 'LOMBA', draf: { ...DRAF, tenggat: '2026-12-01' }, jenis: 'AKADEMIK', panggilanAi: 1, pakaiVisi: false })) }));
    expect(r.diproses.TENGGAT_LEWAT).toBe(1);
    expect(t.lomba.simpan).not.toHaveBeenCalled();
  });

  it('AI tidak tersedia 3× beruntun: postingan dikembalikan, proses berhenti', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', [pg('F1'), pg('F2', 2), pg('F3', 3), pg('F4', 4)]);
    const ekstrak = vi.fn(async (): Promise<HasilEkstrakPos> => ({ hasil: 'GAGAL_AI', panggilanAi: 1, pakaiVisi: false }));
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ekstrakPos: ekstrak }));
    expect(ekstrak).toHaveBeenCalledTimes(3);
    expect(r.diproses.GAGAL).toBe(3);
    expect([...t.baris.values()].every((b) => b.status === 'ANTRE')).toBe(true);
  });

  it('galat di luar pemrosesan postingan: ringkasan menyimpan galat, kunci dilepas (review M-2)', async () => {
    const t = tiruan();
    t.antrean.akunAktif.mockRejectedValueOnce(new Error('DB putus'));
    await expect(jalankanImporIg({ pemicu: 'cron' }, deps(t))).rejects.toThrow('DB putus');
    expect(t.antrean.lepasKunci).toHaveBeenCalledWith(expect.objectContaining({ galat: 'DB putus' }), false);
  });

  it('kunci sudah dipegang pemanggil (tombol): tidak diambil ulang (review M-4)', async () => {
    const t = tiruan();
    await t.antrean.ambilKunci();
    t.antrean.ambilKunci.mockClear();
    const r = await jalankanImporIg({ pemicu: 'tombol', kunciDipegang: true }, deps(t));
    expect(r.dilewati).toBeUndefined();
    expect(t.antrean.ambilKunci).not.toHaveBeenCalled();
    expect(t.antrean.lepasKunci).toHaveBeenCalledOnce();
  });

  describe('pemrosesan paralel', () => {
    const KP = { ...K, paralel: 3 };
    const lambat = (aktif: { n: number; maks: number }) =>
      vi.fn(async (): Promise<HasilEkstrakPos> => {
        aktif.n++;
        aktif.maks = Math.max(aktif.maks, aktif.n);
        await new Promise((r) => setTimeout(r, 5));
        aktif.n--;
        return { hasil: 'LOMBA', draf: { ...DRAF, nama: `Lomba ${Math.random()}` }, jenis: 'AKADEMIK', panggilanAi: 1, pakaiVisi: false };
      });

    it('tiga postingan dibaca bersamaan; semua antrean selesai', async () => {
      const t = tiruan();
      await t.antrean.sisipkanPos('x', ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((k, i) => pg(k, i + 1)));
      const aktif = { n: 0, maks: 0 };
      await jalankanImporIg({ pemicu: 'cron' }, deps(t, { konfig: KP, ekstrakPos: lambat(aktif) }));
      expect(aktif.maks).toBe(3);
      expect([...t.baris.values()].every((b) => b.status === 'SELESAI')).toBe(true);
    });

    it('keputusan simpan mengikuti urutan klaim walau AI postingan pertama paling lambat', async () => {
      const t = tiruan();
      await t.antrean.sisipkanPos('x', ['U1', 'U2', 'U3'].map((k, i) => pg(k, i + 1)));
      const ekstrak = vi.fn(async (p: { permalink: string }): Promise<HasilEkstrakPos> => {
        const pertama = (await t.antrean.klaimBerikut.mock.results[0]!.value) as { permalink: string };
        await new Promise((r) => setTimeout(r, p.permalink === pertama.permalink ? 40 : 1));
        return { hasil: 'LOMBA', draf: { ...DRAF, nama: `Lomba ${p.permalink}` }, jenis: 'AKADEMIK', panggilanAi: 1, pakaiVisi: false };
      });
      await jalankanImporIg({ pemicu: 'cron' }, deps(t, { konfig: KP, ekstrakPos: ekstrak }));
      const diklaim = (await Promise.all(t.antrean.klaimBerikut.mock.results.map((x) => x.value))).filter(Boolean).map((x) => x.kode);
      const diputuskan = t.antrean.selesaikan.mock.calls.map((c) => c[0]);
      expect(diputuskan).toEqual(diklaim);
    });

    it('satu kegagalan AI sementara tidak menghentikan jalan', async () => {
      const t = tiruan();
      await t.antrean.sisipkanPos('x', Array.from({ length: 6 }, (_, i) => pg(`S${i}`, i + 1)));
      let n = 0;
      const ekstrak = vi.fn(async (): Promise<HasilEkstrakPos> =>
        ++n === 2
          ? { hasil: 'GAGAL_AI', panggilanAi: 1, pakaiVisi: false }
          : { hasil: 'LOMBA', draf: { ...DRAF, nama: `Lomba ${n}` }, jenis: 'AKADEMIK', panggilanAi: 1, pakaiVisi: false },
      );
      const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { konfig: KP, ekstrakPos: ekstrak }));
      expect(r.diproses.GAGAL).toBe(1);
      expect([...t.baris.values()].filter((b) => b.status === 'SELESAI')).toHaveLength(5);
    });

    it('anggaran AI tetap dipatuhi walau paralel', async () => {
      const t = tiruan();
      await t.antrean.sisipkanPos('x', Array.from({ length: 10 }, (_, i) => pg(`Q${i}`, i + 1)));
      const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { konfig: { ...KP, maksAi: 4 }, ekstrakPos: lambat({ n: 0, maks: 0 }) }));
      expect(r.ai).toBe(4);
      expect([...t.baris.values()].filter((b) => b.status === 'ANTRE')).toHaveLength(6);
    });

    it('AI tidak tersedia: pekerja lain berhenti, postingan kembali ke antrean', async () => {
      const t = tiruan();
      await t.antrean.sisipkanPos('x', Array.from({ length: 8 }, (_, i) => pg(`G${i}`, i + 1)));
      const ekstrak = vi.fn(async (): Promise<HasilEkstrakPos> => {
        await new Promise((r) => setTimeout(r, 5));
        return { hasil: 'GAGAL_AI', panggilanAi: 1, pakaiVisi: false };
      });
      await jalankanImporIg({ pemicu: 'cron' }, deps(t, { konfig: KP, ekstrakPos: ekstrak }));
      expect(ekstrak.mock.calls.length).toBeLessThanOrEqual(5); // 3 gagal beruntun + 2 yang sedang dibaca
      expect([...t.baris.values()].every((b) => b.status === 'ANTRE')).toBe(true);
    });
  });

  it('galat tak terduga saat memproses: kunci tetap dilepas', async () => {
    const t = tiruan();
    await t.antrean.sisipkanPos('x', [pg('X1')]);
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ekstrakPos: vi.fn(async () => { throw new Error('meledak'); }) }));
    expect(r.diproses.GAGAL).toBe(1); // tidak diklaim ulang di jalan yang sama
    expect(t.baris.get('X1')).toMatchObject({ status: 'ANTRE', percobaan: 1 });
    expect(t.antrean.lepasKunci).toHaveBeenCalledOnce();
  });

  it('pengambilan pertama mengikuti kursor sampai batas, berhenti di postingan > 45 hari', async () => {
    const t = tiruan([{ username: 'baru', pertamaSelesai: false }]);
    const ambil = vi.fn()
      .mockResolvedValueOnce({ ok: true, pos: [pg('P1', 1), pg('P2', 2)], setelah: 'K2', pakai: PAKAI })
      .mockResolvedValueOnce({ ok: true, pos: [pg('P3', 10), pg('P4', 50)], setelah: 'K3', pakai: PAKAI });
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ambilHalaman: ambil }));
    expect(ambil).toHaveBeenCalledTimes(2);
    expect(ambil.mock.calls[1]![3]).toBe('K2');
    expect(r.akun[0]).toMatchObject({ diambil: 4, masuk: 3 });
    expect(t.antrean.tandaiAkun).toHaveBeenCalledWith('baru', { ok: true, pertamaSelesai: true });
  });

  it('pengambilan berkala mengikuti kursor sampai checkpoint tercapai (review I-4)', async () => {
    const t = tiruan([{ username: 'lama', pertamaSelesai: true, kursorBaru: new Date(SEKARANG.getTime() - 5 * 86_400_000) }]);
    const ambil = vi.fn()
      .mockResolvedValueOnce({ ok: true, pos: [pg('Q1', 1), pg('Q2', 2)], setelah: 'K2', pakai: PAKAI })
      .mockResolvedValueOnce({ ok: true, pos: [pg('Q3', 3), pg('Q4', 6)], setelah: 'K3', pakai: PAKAI });
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ambilHalaman: ambil }));
    expect(ambil).toHaveBeenCalledTimes(2);
    expect(ambil.mock.calls[1]![3]).toBe('K2');
    expect(r.akun[0]).toMatchObject({ diambil: 4, masuk: 3 });
  });

  it('pengambilan berkala: postingan sebelum checkpoint diabaikan', async () => {
    const t = tiruan([{ username: 'lama', pertamaSelesai: true, kursorBaru: new Date(SEKARANG.getTime() - 1.5 * 86_400_000) }]);
    const r = await jalankanImporIg({ pemicu: 'cron' }, deps(t, { ambilHalaman: vi.fn(async (): Promise<HasilHalaman> => ({ ok: true, pos: [pg('N1', 1), pg('N2', 2)], setelah: 'K', pakai: PAKAI })) }));
    expect(r.akun[0]).toMatchObject({ diambil: 2, masuk: 1 });
  });
});
