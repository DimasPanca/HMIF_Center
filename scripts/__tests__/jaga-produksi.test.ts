import { describe, expect, it } from 'vitest';

import { REF_DB_PRODUKSI, targetProduksi } from '../jaga-produksi';

describe('targetProduksi', () => {
  it('menandai setiap variabel yang menunjuk proyek produksi', () => {
    const env = {
      DATABASE_URL: `postgresql://postgres.${REF_DB_PRODUKSI}:x@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres`,
      DIRECT_URL: `postgresql://postgres.${REF_DB_PRODUKSI}:x@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`,
      NEXT_PUBLIC_SUPABASE_URL: `https://${REF_DB_PRODUKSI}.supabase.co`,
    };
    expect(targetProduksi(env)).toEqual(['DATABASE_URL', 'DIRECT_URL', 'NEXT_PUBLIC_SUPABASE_URL']);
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
        NEXT_PUBLIC_SUPABASE_URL: `https://${REF_DB_PRODUKSI}.supabase.co`,
      }),
    ).toEqual(['NEXT_PUBLIC_SUPABASE_URL']);
  });
});
