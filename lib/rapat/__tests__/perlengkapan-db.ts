/**
 * Perlengkapan tes DB rapat daring: pengguna uji, konteks, transaksi layanan, pembersihan. Hanya untuk hmif_uji.
 */
import { randomUUID } from 'node:crypto';

import type { Konteks } from '@/lib/auth/guard';
import type { TxKlien } from '@/lib/db/with-audit-context';

import type { Pemanggil } from '../service';

export interface Perlengkapan {
  periodeId: string;
  pengguna: Array<{ id: string; nama: string }>;
  kode: string[];
}

export function konteksUji(p: Perlengkapan, i: number, roles: string[] = ['ANGGOTA']): Konteks {
  const u = p.pengguna[i]!;
  return {
    sesi: { userId: u.id, email: `${u.id}@uji.test`, namaLengkap: u.nama, isActive: true },
    periodeId: p.periodeId,
    roles,
    departemenIds: [],
  } as unknown as Konteks;
}

export const pengurus = (k: Konteks): Pemanggil => ({ jenis: 'PENGURUS', konteks: k });

export async function jalan<T>(fn: (tx: TxKlien) => Promise<T>): Promise<T> {
  const { withServiceContext } = await import('@/lib/db/with-audit-context');
  return withServiceContext(fn, { timeout: 30_000 });
}

/** Membuat `n` pengguna uji; yang indeksnya ada di `berperan` mendapat peran ANGGOTA di periode aktif. */
export async function siapkan(awalan: string, n: number, berperan: number[]): Promise<Perlengkapan> {
  const { db } = await import('@/lib/db/client');
  const [p] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  const [d] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM departemen WHERE kode = 'INT' LIMIT 1`;
  const nim = Date.now().toString().slice(-7);
  const pengguna = Array.from({ length: n }, (_, i) => ({ id: randomUUID(), nama: `${awalan} ${i + 1}` }));
  for (const [i, u] of pengguna.entries()) {
    await db.$executeRaw`INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (${u.id}::uuid, ${u.nama}, ${`8${i}${nim}`}, ${`${u.id}@uji.test`}, true)`;
    if (berperan.includes(i)) {
      await db.$executeRaw`INSERT INTO user_role (user_id, periode_id, role, departemen_id)
        VALUES (${u.id}::uuid, ${p!.id}::uuid, 'ANGGOTA', ${d!.id}::uuid)`;
    }
  }
  return { periodeId: p!.id, pengguna, kode: [] };
}

export async function bereskan(p: Perlengkapan): Promise<void> {
  const { db } = await import('@/lib/db/client');
  const ids = p.pengguna.map((u) => u.id);
  await jalan((tx) => tx.$executeRaw`DELETE FROM rapat WHERE kode = ANY(${p.kode}::text[]) OR dibuat_oleh = ANY(${ids}::uuid[])`);
  await db.$executeRaw`DELETE FROM user_role WHERE user_id = ANY(${ids}::uuid[])`;
  await db.$executeRaw`UPDATE app_user SET is_active = false WHERE id = ANY(${ids}::uuid[])`;
}
