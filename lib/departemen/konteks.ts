/**
 * Subjek akses Ruang Departemen dari sesi: peran + kode departemen di periode aktif. SERVER-ONLY.
 */

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';

import type { SubjekAkses } from './akses';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/konteks.ts adalah modul server-only.');

export async function subjekDari(konteks: Konteks): Promise<SubjekAkses> {
  const dept = konteks.departemenIds.length
    ? await db.departemen.findMany({
        where: { id: { in: konteks.departemenIds } },
        select: { kode: true },
      })
    : [];
  return { roles: konteks.roles, kodeDepartemen: dept.map((d) => d.kode) };
}

/** Hasil service yang seragam (lihat lib/bug/service.ts). */
export type Hasil<T> =
  | { ok: true; nilai: T }
  | {
      ok: false;
      kode: 'VALIDASI_GAGAL' | 'TIDAK_DITEMUKAN' | 'DILARANG' | 'BELUM_SIAP' | 'DUPLIKAT';
      pesan: string;
    };

export const STATUS_HTTP = {
  VALIDASI_GAGAL: 422,
  TIDAK_DITEMUKAN: 404,
  DILARANG: 403,
  BELUM_SIAP: 503,
  DUPLIKAT: 409,
} as const;
