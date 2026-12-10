/** Kolom detail lomba (ADR-085): skema form + server. */
import { describe, expect, it } from 'vitest';

const DASAR = { jenis: 'AKADEMIK', nama: 'Gemastik 2027', tautan: 'https://gemastik.kemdikbud.go.id' };

describe('SkemaLomba kolom detail', { timeout: 60_000 }, () => {
  it('menerima kolom detail dan merapikan tanggal kosong', async () => {
    const { SkemaLomba } = await import('@/lib/departemen/lomba');
    const d = SkemaLomba.parse({ ...DASAR, format: 'HIBRIDA', biaya: 'Gratis', buka_daftar: '2026-12-01', pelaksanaan: '' });
    expect(d).toMatchObject({ format: 'HIBRIDA', biaya: 'Gratis', buka_daftar: '2026-12-01', pelaksanaan: null, hadiah: '', edisi: '' });
  });

  it('format kosong → null; format liar ditolak', async () => {
    const { SkemaLomba } = await import('@/lib/departemen/lomba');
    expect(SkemaLomba.parse({ ...DASAR, format: '' }).format).toBeNull();
    expect(SkemaLomba.parse(DASAR).format).toBeNull();
    expect(SkemaLomba.safeParse({ ...DASAR, format: 'DARING' }).success).toBe(false);
  });

  it('batas panjang mengikuti migrasi 069', async () => {
    const { SkemaLomba } = await import('@/lib/departemen/lomba');
    expect(SkemaLomba.safeParse({ ...DASAR, hadiah: 'x'.repeat(501) }).success).toBe(false);
    expect(SkemaLomba.safeParse({ ...DASAR, edisi: 'x'.repeat(51) }).success).toBe(false);
    expect(SkemaLomba.safeParse({ ...DASAR, buka_daftar: '1 Des' }).success).toBe(false);
  });
});
