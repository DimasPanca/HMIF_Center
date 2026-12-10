/**
 * Satu jalan impor Instagram terhadap DB uji (ADR-085): antrean → AI tiruan → dedup → lomba. Graph API dan AI
 * ditiru; ini menguji SQL & alur, bukan integrasi Meta. Hanya hmif_uji:
 * `npm run uji -- npx vitest run lib/ig/__tests__/db.test.ts`.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';

import type { Penyedia } from '@/lib/dhana/penyedia';
import { muatEnvUji } from '@/lib/testing/env-uji';

import type { HasilHalaman, PosGraph } from '../graph';
import { konfigIg } from '../konfig';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);
const AKUN = 'uji_jalan';
const ID = Date.now().toString(36).toUpperCase();
const NAMA = `Lomba Uji Jalan ${ID}`;
const K = konfigIg({ INSTAGRAM_ACCESS_TOKEN: 't', INSTAGRAM_BUSINESS_ACCOUNT_ID: '17841413248416938', IG_MAKS_AI_PER_JALAN: '10' });

const pos = (kode: string, jamLalu: number, caption: string): PosGraph => ({
  mediaId: `m${kode}`, kode, permalink: `https://www.instagram.com/p/${kode}/`,
  waktu: new Date(Date.now() - jamLalu * 3_600_000).toISOString(), caption, jenis: 'IMAGE', gambar: [],
});

/** AI tiruan: tenggat diambil dari teks "TENGGAT=YYYY-MM-DD" di caption. */
const panggilan: string[] = [];
const ai: Penyedia = {
  nama: 'tiruan',
  tersedia: () => true,
  async tanya(_s, pesan) {
    const teks = pesan.at(-1)!.teks;
    panggilan.push(teks);
    const tenggat = /TENGGAT=(\d{4}-\d{2}-\d{2})/.exec(teks)?.[1] ?? '';
    return { status: 200, jawaban: JSON.stringify({ nama: NAMA, penyelenggara: 'Univ Uji', tenggat, tautan: 'https://daftar.example/uji', keyakinan: 0.9, biaya: 'Gratis' }) };
  },
};

describe.skipIf(!adaDb)('jalankanImporIg ke DB uji', { timeout: 120_000 }, () => {
  afterAll(async () => {
    const { db } = await import('@/lib/db/client');
    await db.$executeRaw`DELETE FROM ig_antrean WHERE kode LIKE ${'UJIJ' + ID + '%'}`;
    await db.$executeRaw`DELETE FROM lomba WHERE nama LIKE ${NAMA + '%'}`;
    await db.$executeRaw`DELETE FROM ig_akun_sumber WHERE username = ${AKUN}`;
    await db.$executeRaw`UPDATE ig_status SET berjalan_sejak = NULL, jeda_sampai = NULL WHERE id = 1`;
  }, 60_000);

  it('perpanjangan tenggat memperbarui satu lomba; caption kembar menjadi REPOST tanpa AI', async () => {
    const { db } = await import('@/lib/db/client');
    const { jalankanImporIg } = await import('../jalan');
    const { ekstrakPos } = await import('../ekstrak');
    await db.$executeRaw`UPDATE ig_akun_sumber SET aktif = false WHERE username <> ${AKUN}`;
    await db.$executeRaw`INSERT INTO ig_akun_sumber (username, pertama_selesai) VALUES (${AKUN}, true) ON CONFLICT DO NOTHING`;
    const k1 = `UJIJ${ID}A`;
    const k2 = `UJIJ${ID}B`;
    const k3 = `UJIJ${ID}C`;
    const caption1 = `Lomba uji jalan tingkat nasional untuk mahasiswa aktif TENGGAT=2027-01-10`;
    const ambil = vi.fn(async (): Promise<HasilHalaman> => ({
      ok: true,
      pos: [pos(k1, 3, caption1), pos(k2, 2, `Lomba uji jalan tingkat nasional untuk mahasiswa aktif diperpanjang TENGGAT=2027-01-20`), pos(k3, 1, `${caption1} #repost`)],
      setelah: null,
      pakai: { persen: 1, pulihMenit: null, mentah: {} },
    }));
    try {
      const r = await jalankanImporIg({ pemicu: 'penjadwal' }, {
        konfig: K,
        ambilHalaman: ambil,
        periksaToken: async () => null,
        ekstrakPos: (p, h, o) => ekstrakPos(p, h, { ...o, rantai: [ai] }),
      });
      expect(r.akun).toEqual([{ username: AKUN, diambil: 3, masuk: 3 }]);
      expect(r.diproses).toMatchObject({ LOMBA_BARU: 1, PERPANJANG: 1, REPOST: 1 });
      expect(panggilan).toHaveLength(2);

      const lomba = await db.$queryRaw<{ id: string; tenggat: string; status: string; biaya: string; riwayat: number }[]>`
        SELECT id::text, tenggat::text, status, biaya, jsonb_array_length(validasi->'riwayat') AS riwayat FROM lomba WHERE nama = ${NAMA}`;
      expect(lomba).toEqual([{ id: expect.any(String), tenggat: '2027-01-20', status: 'KANDIDAT_AI', biaya: 'Gratis', riwayat: 1 }]);
      const antre = await db.$queryRaw<{ kode: string; status: string; hasil: string; lomba_id: string; caption: string }[]>`
        SELECT kode, status, hasil, lomba_id::text, caption FROM ig_antrean WHERE kode LIKE ${'UJIJ' + ID + '%'} ORDER BY kode`;
      expect(antre).toEqual([
        { kode: k1, status: 'SELESAI', hasil: 'LOMBA_BARU', lomba_id: lomba[0]!.id, caption: '' },
        { kode: k2, status: 'SELESAI', hasil: 'PERPANJANG', lomba_id: lomba[0]!.id, caption: '' },
        { kode: k3, status: 'SELESAI', hasil: 'REPOST', lomba_id: lomba[0]!.id, caption: '' },
      ]);
      const [s] = await db.$queryRaw<{ berjalan_sejak: Date | null }[]>`SELECT berjalan_sejak FROM ig_status WHERE id = 1`;
      expect(s!.berjalan_sejak).toBeNull();
    } finally {
      await db.$executeRaw`UPDATE ig_akun_sumber SET aktif = true WHERE username IN ('infolomba', 'csrelatedcompetitions')`;
    }
  });

  it('DIPERBARUI pada lomba TERVERIFIKASI menandai perlu_cek_ulang (review I-5)', async () => {
    const { db } = await import('@/lib/db/client');
    const { muatLombaAktif, simpanKandidat } = await import('../simpan');
    const { rapikanDraf } = await import('@/lib/radar/urai-ekstrak');
    const aktif = await muatLombaAktif();
    const nama = `${NAMA} Verif`;
    const [l] = await db.$queryRaw<{ id: string }[]>`
      INSERT INTO lomba (periode_id, jenis, nama, kategori, bidang, penyelenggara, keterangan, tautan, catatan, status)
      VALUES (${aktif!.periodeId}::uuid, 'AKADEMIK', ${nama}, 'Nasional', '', 'Univ Uji', '', 'https://daftar.example/v', '', 'TERVERIFIKASI')
      RETURNING id::text`;
    const d = rapikanDraf(JSON.stringify({ nama, penyelenggara: 'Univ Uji', tautan: 'https://daftar.example/v', biaya: 'Gratis', keyakinan: 0.9 }), { tautanAsal: 'https://www.instagram.com/p/X/', hariIni: '2026-12-10' })!;
    await simpanKandidat(aktif!.periodeId, { hasil: 'DIPERBARUI', lombaId: l!.id, isi: ['biaya'] }, d, 'AKADEMIK', { akun: AKUN, permalink: 'https://www.instagram.com/p/X/', kode: 'X' });
    const [b] = await db.$queryRaw<{ biaya: string; status: string; cek: boolean | null }[]>`
      SELECT biaya, status, (validasi->>'perlu_cek_ulang')::boolean AS cek FROM lomba WHERE id = ${l!.id}::uuid`;
    expect(b).toEqual({ biaya: 'Gratis', status: 'TERVERIFIKASI', cek: true });
  });
});
