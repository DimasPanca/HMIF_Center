/**
 * ADR-083: impor caption IG menulis KANDIDAT_AI ke periode aktif dan tidak mengimpor postingan yang
 * sama dua kali. Butuh DB uji (hmif_uji).
 */
import { muatEnvUji } from '@/lib/testing/env-uji';
import { afterAll, describe, expect, it } from 'vitest';

import type { Penyedia } from '@/lib/dhana/penyedia';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);

const KODE = `UJIIG${Date.now().toString(36)}`;
const NAMA = `Lomba Uji Impor IG ${KODE}`;

const ai: Penyedia = {
  nama: 'tiruan',
  tersedia: () => true,
  tanya: async () => ({ status: 200, jawaban: JSON.stringify({ nama: NAMA, tenggat: '2027-02-01', kategori: 'Nasional' }) }),
};

describe.skipIf(!adaDb)('impor caption IG ke DB', () => {
  afterAll(async () => {
    const { db } = await import('@/lib/db/client');
    await db.$executeRaw`DELETE FROM lomba WHERE nama = ${NAMA}`;
  });

  it('menyimpan KANDIDAT_AI berlabel akun asal; kiriman ulang dilewati', async () => {
    const { db } = await import('@/lib/db/client');
    const { depsDb, imporCaptionIg } = await import('../impor-ig');
    const deps = await depsDb();
    expect(deps).not.toBeNull();
    const pos = [{ akun: 'infolomba', kode: KODE, caption: 'Lomba uji coba nasional', waktu: '2026-12-09T03:00:00Z' }];

    const r1 = await imporCaptionIg(pos, '2026-12-10', { ...deps!, rantai: [ai] });
    expect(r1).toMatchObject({ baru: 1, dilewati: 0 });
    const [b] = await db.$queryRaw<{ status: string; asal: string; pos_ig: string; tautan: string }[]>`
      SELECT status, validasi->>'asal' AS asal, validasi->>'pos_ig' AS pos_ig, tautan FROM lomba WHERE nama = ${NAMA}`;
    expect(b).toEqual({ status: 'KANDIDAT_AI', asal: 'instagram @infolomba', pos_ig: KODE, tautan: `https://www.instagram.com/p/${KODE}/` });

    const r2 = await imporCaptionIg(pos, '2026-12-10', { ...deps!, rantai: [ai] });
    expect(r2).toMatchObject({ baru: 0, dilewati: 1 });
  }, 60_000);
});
