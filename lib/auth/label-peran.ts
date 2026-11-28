import type { RoleCode } from '@/lib/auth/permissions';

/** Nama peran untuk tampilan. Kode (`KETUA`, `SEKUM`, …) hanya untuk logika dan database. */
export const LABEL_PERAN: Record<RoleCode, string> = {
  ADMIN: 'Admin',
  KETUA: 'Ketua Himpunan',
  WAKIL: 'Wakil Ketua',
  SEKUM: 'Sekretaris Umum',
  BENDUM: 'Bendahara Umum',
  KADEPT: 'Kepala Departemen',
  ANGGOTA: 'Anggota',
  BPH: 'BPH',
};

/** "Ketua Himpunan · Admin"; "Tanpa peran" bila kosong. */
export function labelPeran(roles: readonly RoleCode[]): string {
  return roles.length ? roles.map((r) => LABEL_PERAN[r]).join(' · ') : 'Tanpa peran';
}
