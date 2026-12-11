/**
 * Status panel & kelola akun Instagram (ADR-085, Task 9). Dijalankan lewat db.test.ts (berurutan).
 */
import { afterAll, describe, expect, it } from 'vitest';

import { muatEnvUji } from '@/lib/testing/env-uji';

import type { PosGraph } from '../graph';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);
const TOKEN_PALSU = 'EAAuji-token-rahasia-0123456789';
const ENV = { INSTAGRAM_ACCESS_TOKEN: TOKEN_PALSU, INSTAGRAM_BUSINESS_ACCOUNT_ID: '17841413248416938', META_APP_SECRET: 'rahasia-app-uji' };
const AKUN = 'uji_panel';

const pos = (kode: string): PosGraph => ({
  mediaId: `m${kode}`, kode, permalink: `https://www.instagram.com/p/${kode}/`,
  waktu: new Date(Date.now() - 3_600_000).toISOString(), caption: `Lomba ${kode}`, jenis: 'IMAGE', gambar: [],
});

describe.skipIf(!adaDb)('panel Instagram', { timeout: 120_000 }, () => {
  afterAll(async () => {
    const { db } = await import('@/lib/db/client');
    await db.$executeRaw`DELETE FROM ig_antrean WHERE kode LIKE 'UJIP\\_%'`;
    await db.$executeRaw`DELETE FROM ig_akun_sumber WHERE username = ${AKUN}`;
    await db.$executeRaw`UPDATE ig_status SET token_sah = NULL, token_berlaku_sampai = NULL, token_akses_data_sampai = NULL, token_diperiksa_pada = NULL, token_galat = NULL WHERE id = 1`;
  }, 60_000);

  it('menghitung antrean, daftar gagal, sisa hari token; tanpa token/secret di respons', async () => {
    const { db } = await import('@/lib/db/client');
    const a = await import('../antrean');
    const { statusPanel } = await import('../panel');
    await a.sisipkanPos(AKUN, [pos('UJIP_1'), pos('UJIP_2'), pos('UJIP_3')]);
    await db.$executeRaw`UPDATE ig_antrean SET status = 'GAGAL', galat = 'uji gagal', percobaan = 3 WHERE kode = 'UJIP_3'`;
    await a.simpanStatusToken({ sah: true, abadi: false, berlakuSampai: new Date(Date.now() + 5 * 86_400_000), aksesDataSampai: null, galat: null });

    const p = await statusPanel(ENV);
    expect(p.siap).toBe(true);
    expect(p.antrean.antre).toBeGreaterThanOrEqual(2);
    expect(p.gagal.find((g) => g.kode === 'UJIP_3')).toMatchObject({ akun: AKUN, galat: 'uji gagal', permalink: 'https://www.instagram.com/p/UJIP_3/' });
    expect(p.token).toMatchObject({ status: 'SAH', sisaHari: 5 });
    expect(p.jadwalBerikutnya).toMatch(/T01:00:00/);
    const json = JSON.stringify(p);
    expect(json).not.toContain(TOKEN_PALSU);
    expect(json).not.toContain('rahasia-app-uji');
  });

  it('token Page abadi: sisa hari mengikuti batas akses data Meta', async () => {
    const a = await import('../antrean');
    const { statusPanel } = await import('../panel');
    await a.simpanStatusToken({ sah: true, abadi: true, berlakuSampai: null, aksesDataSampai: new Date(Date.now() + 10 * 86_400_000), galat: null });
    const p = await statusPanel(ENV);
    expect(p.token).toMatchObject({ status: 'SAH', berlakuSampai: null, sisaHari: 10 });
    expect(p.token.aksesDataSampai).not.toBeNull();
  });

  it('daftar lomba bulanan ikut memuat lomba tanpa tenggat (kandidat Instagram); ekspor tidak', async () => {
    const { db } = await import('@/lib/db/client');
    const { daftarLomba } = await import('@/lib/departemen/lomba');
    const [p] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
    const nama = `Lomba Uji Tanpa Tenggat ${Date.now()}`;
    await db.$executeRaw`
      INSERT INTO lomba (periode_id, jenis, nama, kategori, bidang, penyelenggara, keterangan, tenggat, tenggat_teks, tautan, catatan, status, validasi)
      VALUES (${p!.id}::uuid, 'AKADEMIK', ${nama}, 'Nasional', '', 'Univ Uji', '', NULL, '', 'https://www.instagram.com/p/UJIP_TT/', '', 'KANDIDAT_AI', '{}'::jsonb)`;
    try {
      const tampil = await daftarLomba(p!.id, 'AKADEMIK', '2099-01', { tanpaTenggat: true });
      expect(tampil.find((l) => l.nama === nama)).toMatchObject({ tenggat: null, status: 'KANDIDAT_AI' });
      const ekspor = await daftarLomba(p!.id, 'AKADEMIK', '2099-01');
      expect(ekspor.find((l) => l.nama === nama)).toBeUndefined();
    } finally {
      await db.$executeRaw`DELETE FROM lomba WHERE nama = ${nama}`;
    }
  });

  it('daftar lomba mendatang: tenggat >= hari ini atau kosong; yang lewat tidak; ada waktu ditambahkan', async () => {
    const { db } = await import('@/lib/db/client');
    const { daftarLomba } = await import('@/lib/departemen/lomba');
    const [p] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
    const dasar = `Lomba Uji Mendatang ${Date.now()}`;
    const isi = async (akhir: string, tenggat: string | null) => db.$executeRaw`
      INSERT INTO lomba (periode_id, jenis, nama, kategori, bidang, penyelenggara, keterangan, tenggat, tenggat_teks, tautan, catatan, status, validasi)
      VALUES (${p!.id}::uuid, 'AKADEMIK', ${`${dasar} ${akhir}`}, 'Nasional', '', 'Univ Uji', '', ${tenggat}::date, '', 'https://contoh.id/l', '', 'KANDIDAT_AI', '{}'::jsonb)`;
    await isi('lewat', '2099-01-09');
    await isi('hari-ini', '2099-01-10');
    await isi('nanti', '2099-03-01');
    await isi('kosong', null);
    try {
      const r = (await daftarLomba(p!.id, 'AKADEMIK', null, { mendatang: '2099-01-10' })).filter((l) => l.nama.startsWith(dasar));
      expect(r.map((l) => l.nama.slice(dasar.length + 1))).toEqual(['hari-ini', 'nanti', 'kosong']);
      expect(r[0]!.dibuat_pada).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    } finally {
      await db.$executeRaw`DELETE FROM lomba WHERE nama LIKE ${dasar + '%'}`;
    }
  });

  it('tanpa env token: belum siap, token BELUM_ADA', async () => {
    const { statusPanel } = await import('../panel');
    const p = await statusPanel({});
    expect(p.siap).toBe(false);
    expect(p.token.status).toBe('BELUM_ADA');
  });

  it('tambah akun: normalisasi, duplikat ditolak, batas akun aktif; ubah aktif', async () => {
    const { withServiceContext } = await import('@/lib/db/with-audit-context');
    const { tambahAkun, ubahAkun } = await import('../panel');
    const r1 = await withServiceContext((tx) => tambahAkun(tx, { username: ' @Uji_Panel ' }, null, 30));
    expect(r1).toEqual({ ok: true, nilai: { username: AKUN } });
    const r2 = await withServiceContext((tx) => tambahAkun(tx, { username: AKUN }, null, 30));
    expect(r2).toMatchObject({ ok: false, kode: 'DUPLIKAT' });
    const r3 = await withServiceContext((tx) => tambahAkun(tx, { username: 'uji_lain' }, null, 1));
    expect(r3).toMatchObject({ ok: false, kode: 'VALIDASI_GAGAL' });
    expect(await withServiceContext((tx) => tambahAkun(tx, { username: 'bukan akun!' }, null, 30))).toMatchObject({ ok: false, kode: 'VALIDASI_GAGAL' });
    expect(await withServiceContext((tx) => ubahAkun(tx, { username: AKUN, aktif: false }))).toEqual({ ok: true, nilai: { username: AKUN, aktif: false } });
    expect(await withServiceContext((tx) => ubahAkun(tx, { username: 'tidak_ada_akun', aktif: true }))).toMatchObject({ ok: false, kode: 'TIDAK_DITEMUKAN' });
  });
});
