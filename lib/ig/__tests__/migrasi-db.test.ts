/**
 * ADR-085 migrasi 069: kolom detail lomba dan tabel antrean Instagram. Hanya hmif_uji:
 * `npm run uji -- npx vitest run lib/ig/__tests__/migrasi-db.test.ts`.
 */
import { describe, expect, it } from 'vitest';

import { muatEnvUji } from '@/lib/testing/env-uji';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);

const KOLOM_BARU = [
  'buka_daftar', 'pelaksanaan', 'pelaksanaan_teks', 'biaya', 'hadiah', 'format',
  'lokasi', 'sasaran', 'tema', 'tautan_panduan', 'edisi',
];
const TABEL_IG = ['ig_akun_sumber', 'ig_antrean', 'ig_status', 'ig_pemakaian_harian'];

describe.skipIf(!adaDb)('migrasi 069 Instagram Graph', () => {
  it('menambah kolom detail lomba', async () => {
    const { db } = await import('@/lib/db/client');
    const baris = await db.$queryRaw<{ column_name: string }[]>`
      SELECT column_name::text FROM information_schema.columns WHERE table_name = 'lomba'`;
    const ada = new Set(baris.map((b) => b.column_name));
    for (const k of KOLOM_BARU) expect(ada.has(k), k).toBe(true);
  });

  it('format lomba hanya ONLINE/OFFLINE/HIBRIDA', async () => {
    const { db } = await import('@/lib/db/client');
    const [p] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
    const nama = `Uji Format ${Date.now()}`;
    const sisip = (format: string) => db.$executeRaw`
      INSERT INTO lomba (periode_id, jenis, nama, tautan, format)
      VALUES (${p!.id}::uuid, 'AKADEMIK', ${nama + format}, 'https://contoh.id', ${format})`;
    try {
      await expect(sisip('DARING')).rejects.toThrow();
      await expect(sisip('HIBRIDA')).resolves.toBe(1);
    } finally {
      await db.$executeRaw`DELETE FROM lomba WHERE nama LIKE ${nama + '%'}`;
    }
  });

  it('status tunggal dan akun sumber awal tersedia', async () => {
    const { db } = await import('@/lib/db/client');
    const [s] = await db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM ig_status`;
    expect(s!.n).toBe(1);
    const akun = await db.$queryRaw<{ username: string }[]>`
      SELECT username FROM ig_akun_sumber WHERE aktif ORDER BY username`;
    expect(akun.map((a) => a.username)).toEqual(expect.arrayContaining(['csrelatedcompetitions', 'infolomba']));
  });

  it('antrean menolak status liar dan kode ganda', async () => {
    const { db } = await import('@/lib/db/client');
    const kode = `UJI_MIG_${Date.now().toString(36)}`;
    const sisip = (status: string) => db.$executeRaw`
      INSERT INTO ig_antrean (kode, media_id, akun, permalink, waktu_pos, status)
      VALUES (${kode}, '1', 'infolomba', 'https://www.instagram.com/p/x/', now(), ${status})`;
    try {
      await expect(sisip('ASAL')).rejects.toThrow();
      await expect(sisip('ANTRE')).resolves.toBe(1);
      await expect(sisip('ANTRE')).rejects.toThrow();
    } finally {
      await db.$executeRaw`DELETE FROM ig_antrean WHERE kode = ${kode}`;
    }
  });

  it('RLS menyala dan klien tidak punya hak', async () => {
    const { db } = await import('@/lib/db/client');
    for (const t of TABEL_IG) {
      const [r] = await db.$queryRaw<{ rls: boolean; hak: boolean }[]>`
        SELECT c.relrowsecurity AS rls, has_table_privilege('authenticated', c.oid, 'SELECT') AS hak
        FROM pg_class c WHERE c.relname = ${t}`;
      expect(r, t).toEqual({ rls: true, hak: false });
    }
  });
});
