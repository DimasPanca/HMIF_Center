import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { anggotaDept, bacaAspirasi, bacaRuang, ruangTerlihat, type SubjekAkses } from '../akses';
import { bukaSandi, sandikan, sandiSiap } from '../internal/sandi';

const KUNCI = randomBytes(32).toString('base64');
const s = (roles: SubjekAkses['roles'], kode: string[] = []): SubjekAkses => ({
  roles,
  kodeDepartemen: kode,
});

describe('sandi aspirasi (AES-256-GCM)', () => {
  it('membuka kembali teks yang disandikan, dan tiap sandi berbeda (IV acak)', () => {
    const a = sandikan('AC lab rusak', KUNCI);
    const b = sandikan('AC lab rusak', KUNCI);
    expect(a).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(a).not.toBe(b);
    expect(a).not.toContain('AC lab');
    expect(bukaSandi(a, KUNCI)).toBe('AC lab rusak');
  });

  it('kunci lain atau sandi yang diubah tidak bisa dibuka (null, bukan melempar)', () => {
    const a = sandikan('rahasia', KUNCI);
    expect(bukaSandi(a, randomBytes(32).toString('base64'))).toBeNull();
    const rusak = a.slice(0, -2) + (a.endsWith('AA') ? 'BB' : 'AA');
    expect(bukaSandi(rusak, KUNCI)).toBeNull();
    expect(bukaSandi('teks polos', KUNCI)).toBeNull();
  });

  it('tanpa kunci sah: belum siap dan menolak menyandikan', () => {
    expect(sandiSiap('')).toBe(false);
    expect(sandiSiap(Buffer.alloc(16).toString('base64'))).toBe(false);
    expect(sandiSiap(KUNCI)).toBe(true);
    expect(() => sandikan('x', 'pendek')).toThrow(/ASPIRASI_KUNCI/);
  });
});

describe('akses Ruang Departemen', () => {
  it('aspirasi HANYA Kadept Internal dan Ketua', () => {
    expect(bacaAspirasi(s(['KETUA']))).toBe(true);
    expect(bacaAspirasi(s(['KADEPT'], ['INT']))).toBe(true);
    for (const subjek of [
      s(['ADMIN']),
      s(['BPH'], ['INT']),
      s(['WAKIL']),
      s(['SEKUM']),
      s(['ANGGOTA'], ['INT']),
      s(['KADEPT'], ['EKS']),
    ]) {
      expect(bacaAspirasi(subjek)).toBe(false);
    }
  });

  it('ruang dibaca pengurusnya, Ketua, dan Wakil; ditulis pengurusnya saja', () => {
    expect(bacaRuang(s(['ANGGOTA'], ['INT']), 'INT')).toBe(true);
    expect(bacaRuang(s(['WAKIL']), 'INT')).toBe(true);
    expect(bacaRuang(s(['KADEPT'], ['EKS']), 'INT')).toBe(false);
    expect(bacaRuang(s(['ADMIN']), 'INT')).toBe(false);
    expect(anggotaDept(s(['KETUA']), 'INT')).toBe(false);
    expect(anggotaDept(s(['BPH'], ['INT']), 'INT')).toBe(false);
  });

  it('ruangTerlihat mengikuti struktur organisasi', () => {
    expect(ruangTerlihat(s(['KADEPT'], ['INT']))).toEqual(['INT']);
    expect(ruangTerlihat(s(['KETUA']))).toHaveLength(6);
  });
});
