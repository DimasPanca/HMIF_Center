import { describe, expect, it } from 'vitest';

import { ENDPOINT_NEON_PRODUKSI, REF_DB_PRODUKSI, targetProduksi } from '../jaga-produksi';

describe('targetProduksi', () => {
  it('menandai setiap variabel yang menunjuk proyek produksi', () => {
    const env = {
      DATABASE_URL: `postgresql://postgres.${REF_DB_PRODUKSI}:x@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres`,
      DIRECT_URL: `postgresql://postgres.${REF_DB_PRODUKSI}:x@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`,
      NEXT_PUBLIC_SUPABASE_URL: `https://${REF_DB_PRODUKSI}.supabase.co`,
    };
    expect(targetProduksi(env)).toEqual(['DATABASE_URL', 'DIRECT_URL']);
  });

  it('meloloskan proyek uji dan variabel kosong', () => {
    expect(
      targetProduksi({
        DATABASE_URL: 'postgresql://postgres.qkveiekmmfyaqtotlmmb:x@aws-0-ap-southeast-2.pooler.supabase.com:6543/postgres',
        NEXT_PUBLIC_SUPABASE_URL: 'https://qkveiekmmfyaqtotlmmb.supabase.co',
        DIRECT_URL: undefined,
      }),
    ).toEqual([]);
  });

  it('tetap menangkap campuran: satu variabel uji, satu produksi', () => {
    expect(
      targetProduksi({
        DATABASE_URL: 'postgresql://postgres.qkveiekmmfyaqtotlmmb:x@host:6543/postgres',
        DIRECT_URL: `postgresql://postgres.${REF_DB_PRODUKSI}:x@host:5432/postgres`,
      }),
    ).toEqual(['DIRECT_URL']);
  });

  it('NEXT_PUBLIC_SUPABASE_URL tidak lagi menentukan database (ADR-078)', () => {
    expect(targetProduksi({ NEXT_PUBLIC_SUPABASE_URL: `https://${REF_DB_PRODUKSI}.supabase.co` })).toEqual([]);
  });

  it('Neon (ADR-078): database neondb di endpoint produksi ditolak, hmif_uji di endpoint yang sama lolos', () => {
    const host = `${ENDPOINT_NEON_PRODUKSI}-pooler.c-2.ap-southeast-1.aws.neon.tech`;
    expect(
      targetProduksi({
        DATABASE_URL: `postgresql://neondb_owner:x@${host}/neondb?sslmode=require`,
        DIRECT_URL: `postgresql://neondb_owner:x@${host}/hmif_uji?sslmode=require`,
      }),
    ).toEqual(['DATABASE_URL']);
  });

  it('Neon tanpa nama database dianggap produksi (gagal aman)', () => {
    expect(targetProduksi({ DATABASE_URL: `postgresql://neondb_owner:x@${ENDPOINT_NEON_PRODUKSI}.neon.tech` })).toEqual(['DATABASE_URL']);
  });

  it('endpoint Neon lain tidak dianggap produksi', () => {
    expect(targetProduksi({ DATABASE_URL: 'postgresql://u:x@ep-lain-123.neon.tech/neondb' })).toEqual([]);
  });
});
