/**
 * Reset password oleh Admin (ADR-081): validasi, larangan reset diri sendiri, efek ke kredensial,
 * sesi, dan audit — tanpa password atau hash di audit.
 */
import { describe, expect, it } from 'vitest';

import type { Konteks } from '../guard';
import { resetSandiOlehAdmin, SkemaResetSandi } from '../reset-sandi';
import { verifikasiSandi } from '../sandi';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const TARGET = '22222222-2222-4222-8222-222222222222';
const PERIODE = '33333333-3333-4333-8333-333333333333';

const konteks = {
  sesi: { userId: ADMIN, email: 'admin@hmif.test', namaLengkap: 'Admin', isActive: true },
  periodeId: PERIODE,
  roles: ['ADMIN'],
  departemenIds: [],
} as unknown as Konteks;

interface Panggilan {
  sql: string;
  params: unknown[];
}

function klienTiruan(hasil: unknown[] = []) {
  const panggilan: Panggilan[] = [];
  let ke = 0;
  const rekam = (strings: TemplateStringsArray, ...params: unknown[]) => {
    const sql = strings.raw.map((s, i) => s + (i < params.length ? `$${i + 1}` : '')).join('').replace(/\s+/g, ' ').trim();
    panggilan.push({ sql, params });
    return Promise.resolve(hasil[ke++] ?? []);
  };
  return { panggilan, tx: { $queryRaw: rekam, $executeRaw: rekam } as unknown as Parameters<typeof resetSandiOlehAdmin>[0] };
}

describe('SkemaResetSandi', () => {
  it('memakai aturan password aplikasi dan batas 128 karakter', () => {
    expect(SkemaResetSandi.safeParse({ sandi_baru: 'Sementara1' }).success).toBe(true);
    expect(SkemaResetSandi.safeParse({ sandi_baru: 'pendek1' }).success).toBe(false);
    expect(SkemaResetSandi.safeParse({ sandi_baru: 'tanpaangka' }).success).toBe(false);
    expect(SkemaResetSandi.safeParse({ sandi_baru: `a1${'x'.repeat(127)}` }).success).toBe(false);
  });
});

describe('resetSandiOlehAdmin', () => {
  it('menolak reset akun sendiri tanpa menyentuh database', async () => {
    const k = klienTiruan();
    const h = await resetSandiOlehAdmin(k.tx, konteks, ADMIN, { sandi_baru: 'Sementara1' });
    expect(h).toMatchObject({ ok: false, kode: 'TIDAK_BOLEH' });
    expect(k.panggilan).toHaveLength(0);
  });

  it('menolak password lemah tanpa menyentuh database', async () => {
    const k = klienTiruan();
    const h = await resetSandiOlehAdmin(k.tx, konteks, TARGET, { sandi_baru: 'abc' });
    expect(h).toMatchObject({ ok: false, kode: 'TIDAK_VALID' });
    expect(k.panggilan).toHaveLength(0);
  });

  it('akun tidak ada → TIDAK_DITEMUKAN, tidak menulis apa pun', async () => {
    const k = klienTiruan([[]]);
    const h = await resetSandiOlehAdmin(k.tx, konteks, TARGET, { sandi_baru: 'Sementara1' });
    expect(h).toMatchObject({ ok: false, kode: 'TIDAK_DITEMUKAN' });
    expect(k.panggilan).toHaveLength(1);
  });

  it('menyimpan hash dengan wajib_ganti, mengakhiri sesi, mencatat audit tanpa password/hash', async () => {
    const k = klienTiruan([[{ id: TARGET, email: 'budi@hmif.test' }], 1, 3, 1]);
    const h = await resetSandiOlehAdmin(k.tx, konteks, TARGET, { sandi_baru: 'Sementara1' });
    expect(h).toEqual({ ok: true, nilai: { sesiDiakhiri: 3 } });

    const simpan = k.panggilan.find((p) => p.sql.includes('INSERT INTO kredensial'))!;
    expect(simpan.sql).toMatch(/wajib_ganti/);
    expect(simpan.sql).toMatch(/wajib_ganti = true/);
    const hash = simpan.params.find((x) => typeof x === 'string' && x.startsWith('scrypt$')) as string;
    expect((await verifikasiSandi('Sementara1', hash)).cocok).toBe(true);

    expect(k.panggilan.some((p) => /DELETE FROM sesi_login WHERE user_id = \$1/.test(p.sql) && p.params[0] === TARGET)).toBe(true);

    const audit = k.panggilan.find((p) => p.sql.includes('INSERT INTO audit_log'))!;
    expect(audit.sql).toMatch(/'RESET_PASSWORD'/);
    expect(audit.params).toEqual(expect.arrayContaining([ADMIN, PERIODE, TARGET]));
    const teksAudit = JSON.stringify(audit.params);
    expect(teksAudit).not.toContain('Sementara1');
    expect(teksAudit).not.toContain('scrypt$');
  });
});

describe('buatSandiAcak (dialog reset Admin)', () => {
  it('12 karakter, lolos aturan password, tanpa karakter yang mudah tertukar', async () => {
    const { buatSandiAcak } = await import('@/components/pengguna/DialogResetSandi');
    const { kataSandi } = await import('../skema-pengguna');
    for (let i = 0; i < 200; i++) {
      const s = buatSandiAcak();
      expect(s).toHaveLength(12);
      expect(kataSandi.safeParse(s).success).toBe(true);
      expect(s).not.toMatch(/[01OIl]/);
    }
    // Sumber acak terburuk (semua nol) tetap menghasilkan huruf + angka.
    expect(kataSandi.safeParse(buatSandiAcak((n) => new Uint32Array(n))).success).toBe(true);
  });
});
