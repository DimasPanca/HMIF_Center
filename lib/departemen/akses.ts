/**
 * Akses Ruang Departemen (ADR-066, docs/ai/FITUR_DEPARTEMEN.md). Lapis aplikasi; lapis database
 * = `anggota_dept()`, `baca_ruang_dept()`, `baca_aspirasi()` (migrasi 055). Modul murni.
 *
 *   baca ruang departemen   pengurus departemen itu (Kadept/Anggota) + Ketua + Wakil
 *   tulis                   pengurus departemen itu
 *   baca aspirasi           HANYA Kadept Internal + Ketua (bukan Admin, BPH, Wakil, Sekum)
 */

import type { RoleCode } from '@/lib/auth/permissions';

export type KodeDept = 'KAD' | 'MIKAT' | 'INT' | 'EKS' | 'KOMINFO' | 'RND';

export const NAMA_DEPT: Record<KodeDept, string> = {
  KAD: 'Kaderisasi',
  MIKAT: 'Minat dan Bakat',
  INT: 'Internal',
  EKS: 'Eksternal',
  KOMINFO: 'Kominfo',
  RND: 'Riset and Development',
};

export const SLUG_DEPT: Record<KodeDept, string> = {
  KAD: 'kaderisasi',
  MIKAT: 'minat-bakat',
  INT: 'internal',
  EKS: 'eksternal',
  KOMINFO: 'kominfo',
  RND: 'riset',
};

export interface SubjekAkses {
  roles: readonly RoleCode[];
  /** Kode departemen pengguna di periode aktif. */
  kodeDepartemen: readonly string[];
}

export const anggotaDept = (s: SubjekAkses, kode: KodeDept) =>
  (s.roles.includes('KADEPT') || s.roles.includes('ANGGOTA')) && s.kodeDepartemen.includes(kode);

export const kadeptDept = (s: SubjekAkses, kode: KodeDept) =>
  s.roles.includes('KADEPT') && s.kodeDepartemen.includes(kode);

export const bacaRuang = (s: SubjekAkses, kode: KodeDept) =>
  anggotaDept(s, kode) || s.roles.includes('KETUA') || s.roles.includes('WAKIL');

export const bacaAspirasi = (s: SubjekAkses) => s.roles.includes('KETUA') || kadeptDept(s, 'INT');

/** Ruang yang terlihat pengguna, urut seperti struktur organisasi. */
export function ruangTerlihat(s: SubjekAkses): KodeDept[] {
  return (Object.keys(NAMA_DEPT) as KodeDept[]).filter((k) => bacaRuang(s, k));
}
