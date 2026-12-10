/**
 * Antrean persisten Instagram (ADR-085, spec §5.3–5.4). Hanya hmif_uji:
 * `npm run uji -- npx vitest run lib/ig/__tests__/db.test.ts`.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { muatEnvUji } from '@/lib/testing/env-uji';

import type { PosGraph } from '../graph';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);
const AKUN = 'uji_antrean';

const pos = (kode: string, hariLalu: number, caption = `Lomba ${kode} tingkat nasional untuk mahasiswa aktif seluruh Indonesia`): PosGraph => ({
  mediaId: `m${kode}`,
  kode,
  permalink: `https://www.instagram.com/p/${kode}/`,
  waktu: new Date(Date.now() - hariLalu * 86_400_000).toISOString(),
  caption,
  jenis: 'IMAGE',
  gambar: ['https://cdn.example/a.jpg'],
});

describe.skipIf(!adaDb)('antrean Instagram', { timeout: 60_000 }, () => {
  const bersih = async () => {
    const { db } = await import('@/lib/db/client');
    await db.$executeRaw`DELETE FROM ig_antrean WHERE kode LIKE 'UJI\\_%'`;
    await db.$executeRaw`DELETE FROM ig_akun_sumber WHERE username = ${AKUN}`;
    await db.$executeRaw`UPDATE ig_status SET berjalan_sejak = NULL, jeda_sampai = NULL WHERE id = 1`;
  };
  beforeEach(bersih, 60_000);
  afterAll(bersih, 60_000);

  it('kunci: hanya satu pemegang; kunci basi > 10 menit bisa diambil', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    expect(await a.ambilKunci()).toBe(true);
    expect(await a.ambilKunci()).toBe(false);
    await db.$executeRaw`UPDATE ig_status SET berjalan_sejak = now() - interval '11 minutes' WHERE id = 1`;
    expect(await a.ambilKunci()).toBe(true);
    await a.lepasKunciSaja();
    expect((await a.bacaStatus()).berjalanSejak).toBeNull();
    expect(await a.ambilKunci()).toBe(true);
    await a.lepasKunci({ uji: true }, true);
    const s = await a.bacaStatus();
    expect(s.berjalanSejak).toBeNull();
    expect(s.jalanTerakhir).toEqual({ uji: true });
    expect(s.ambilTerakhirOk).not.toBeNull();
  });

  it('sisip: kode ganda diabaikan, checkpoint akun maju ke postingan terbaru', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    await db.$executeRaw`INSERT INTO ig_akun_sumber (username) VALUES (${AKUN})`;
    expect(await a.sisipkanPos(AKUN, [pos('UJI_A', 2), pos('UJI_B', 1)])).toBe(2);
    expect(await a.sisipkanPos(AKUN, [pos('UJI_B', 1)])).toBe(0);
    // Checkpoint akun tercatat di audit sebagai 'sistem' (review M-3).
    const [au] = await db.$queryRaw<{ user_agent: string | null }[]>`
      SELECT user_agent FROM audit_log WHERE entitas = 'ig_akun_sumber' AND aksi = 'UPDATE' ORDER BY id DESC LIMIT 1`;
    expect(au!.user_agent).toBe('sistem');
    const [akun] = (await a.akunAktif(30)).filter((x) => x.username === AKUN);
    expect(akun!.kursorBaru!.getTime()).toBeGreaterThan(Date.now() - 1.1 * 86_400_000);
    const [h] = await db.$queryRaw<{ hash_caption: string; media: unknown }[]>`SELECT hash_caption, media FROM ig_antrean WHERE kode = 'UJI_A'`;
    expect(h!.hash_caption).toMatch(/^[0-9a-f]{64}$/);
    expect(h!.media).toEqual({ jenis: 'IMAGE', gambar: ['https://cdn.example/a.jpg'] });
  });

  it('klaim bersamaan mendapat postingan berbeda; urutan terlama/terbaru', async () => {
    const a = await import('../antrean');
    await a.sisipkanPos(AKUN, [pos('UJI_LAMA', 3), pos('UJI_TENGAH', 2), pos('UJI_BARU', 1)]);
    expect((await a.klaimBerikut(true))!.kode).toBe('UJI_BARU');
    const [x, y] = await Promise.all([a.klaimBerikut(false), a.klaimBerikut(false)]);
    expect(new Set([x!.kode, y!.kode])).toEqual(new Set(['UJI_LAMA', 'UJI_TENGAH']));
    expect(await a.klaimBerikut(false)).toBeNull();
    expect(x!.percobaan).toBe(1);
    await a.gagalkan('UJI_LAMA', 'uji');
    expect(await a.klaimBerikut(false, ['UJI_LAMA'])).toBeNull();
    expect((await a.klaimBerikut(false))!.kode).toBe('UJI_LAMA');
    expect(x!.gambar).toEqual(['https://cdn.example/a.jpg']);
  });

  it('klaim basi dipulihkan; gagal 3× menjadi GAGAL lalu bisa dicoba lagi', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    await a.sisipkanPos(AKUN, [pos('UJI_G', 1)]);
    await a.klaimBerikut(false);
    await db.$executeRaw`UPDATE ig_antrean SET diklaim_pada = now() - interval '11 minutes' WHERE kode = 'UJI_G'`;
    expect(await a.pulihkanBasi()).toBe(1);
    // Klaim yang terputus ikut dihitung sebagai percobaan (postingan yang selalu memutus fungsi tidak berulang tanpa akhir).
    for (let i = 0; i < 2; i++) {
      const k = await a.klaimBerikut(false);
      expect(k!.kode).toBe('UJI_G');
      await a.gagalkan('UJI_G', `galat ${i}`);
    }
    expect(await a.klaimBerikut(false)).toBeNull();
    const h = await a.hitungAntrean();
    expect(h.gagal).toBeGreaterThanOrEqual(1);
    expect(await a.cobaLagi('UJI_G')).toBe(true);
    expect((await a.klaimBerikut(false))!.percobaan).toBe(1);
  });

  it('klaim basi pada percobaan ke-3 menjadi GAGAL; GAGAL tidak menyimpan URL media (review I-1, I-6)', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    await a.sisipkanPos(AKUN, [pos('UJI_B3', 1), pos('UJI_PM', 2)]);
    await db.$executeRaw`UPDATE ig_antrean SET status = 'DIPROSES', percobaan = 3, diklaim_pada = now() - interval '11 minutes' WHERE kode = 'UJI_B3'`;
    expect(await a.pulihkanBasi()).toBe(1);
    await a.klaimBerikut(false);
    await a.gagalkan('UJI_PM', 'Poster tidak bisa dibuka.', true);
    const b = await db.$queryRaw<{ kode: string; status: string; media: unknown }[]>`
      SELECT kode, status, media FROM ig_antrean WHERE kode IN ('UJI_B3', 'UJI_PM') ORDER BY kode`;
    expect(b).toEqual([
      { kode: 'UJI_B3', status: 'GAGAL', media: {} },
      { kode: 'UJI_PM', status: 'GAGAL', media: {} },
    ]);
  });

  it('caption pendek tidak di-hash (review C-1); token rusak memaksa pemeriksaan ulang (review M-1)', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    await a.sisipkanPos(AKUN, [pos('UJI_PD', 1, '#lomba #infolomba 🏆')]);
    const [h] = await db.$queryRaw<{ hash_caption: string }[]>`SELECT hash_caption FROM ig_antrean WHERE kode = 'UJI_PD'`;
    expect(h!.hash_caption).toBe('');
    await a.simpanStatusToken({ sah: true, abadi: true, berlakuSampai: null, aksesDataSampai: null, galat: null });
    await a.tandaiTokenRusak('Meta 190');
    expect((await a.bacaStatus()).token).toMatchObject({ sah: false, diperiksaPada: null });
  });

  it('selesai mengosongkan caption & media; kembar hash ditemukan', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    await a.sisipkanPos(AKUN, [pos('UJI_S1', 2, 'Lomba X tingkat nasional untuk mahasiswa aktif seluruh Indonesia #promo'), pos('UJI_S2', 1, 'lomba x tingkat nasional untuk mahasiswa aktif seluruh indonesia')]);
    const k = await a.klaimBerikut(false);
    expect(k!.kode).toBe('UJI_S1');
    await a.selesaikan('UJI_S1', 'BUKAN_LOMBA', null, true);
    const [b] = await db.$queryRaw<{ status: string; caption: string; media: unknown; pakai_visi: boolean }[]>`
      SELECT status, caption, media, pakai_visi FROM ig_antrean WHERE kode = 'UJI_S1'`;
    expect(b).toEqual({ status: 'SELESAI', caption: '', media: {}, pakai_visi: true });
    expect(await a.kembarHash(k!.hashCaption, 'UJI_S2')).toEqual({ kode: 'UJI_S1', lombaId: null, hasil: 'BUKAN_LOMBA' });
    expect(await a.kembarHash(k!.hashCaption, 'UJI_S1')).toBeNull();
  });

  it('kedaluwarsa > 45 hari; retensi 90 hari', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    await a.sisipkanPos(AKUN, [pos('UJI_TUA', 46), pos('UJI_MUDA', 1), pos('UJI_ARSIP', 1)]);
    expect(await a.kedaluwarsakan()).toBe(1);
    const [t] = await db.$queryRaw<{ status: string; caption: string }[]>`SELECT status, caption FROM ig_antrean WHERE kode = 'UJI_TUA'`;
    expect(t).toEqual({ status: 'KEDALUWARSA', caption: '' });
    await db.$executeRaw`UPDATE ig_antrean SET status = 'SELESAI', selesai_pada = now() - interval '91 days' WHERE kode = 'UJI_ARSIP'`;
    expect(await a.bersihkanLama()).toBe(1);
  });

  it('pemakaian harian dijumlahkan; status token & jeda tersimpan', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    const tgl = '2001-01-01';
    try {
      await a.catatPemakaian(tgl, { meta: 2, ai: 1 });
      await a.catatPemakaian(tgl, { meta: 1, visi: 1, gagalAi: 1 });
      const [p] = await db.$queryRaw<{ panggilan_meta: number; panggilan_ai: number; visi: number; gagal_ai: number }[]>`
        SELECT panggilan_meta, panggilan_ai, visi, gagal_ai FROM ig_pemakaian_harian WHERE tanggal = ${tgl}::date`;
      expect(p).toEqual({ panggilan_meta: 3, panggilan_ai: 1, visi: 1, gagal_ai: 1 });
    } finally {
      await db.$executeRaw`DELETE FROM ig_pemakaian_harian WHERE tanggal = ${tgl}::date`;
    }
    const sampai = new Date(Date.now() + 3_600_000);
    await a.setJeda(sampai);
    await a.simpanStatusToken({ sah: true, abadi: false, berlakuSampai: sampai, aksesDataSampai: null, galat: null });
    await a.simpanPakaiMeta({ persen: 12, pulihMenit: null, mentah: { app: { call_count: 12 } } });
    const s = await a.bacaStatus();
    expect(s.jedaSampai?.getTime()).toBe(sampai.getTime());
    expect(s.token).toMatchObject({ sah: true, abadi: false, galat: null });
    expect(s.pakaiMeta).toMatchObject({ persen: 12 });
  });
});
