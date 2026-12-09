/**
 * Kontak darurat pengurus (ADR-079, migrasi 066). Server-only.
 *
 *   baca   ADMIN/KETUA/WAKIL/SEKUM semua; KADEPT departemen yang ia pimpin; setiap orang miliknya sendiri
 *   tulis  ADMIN/SEKUM (`pengurus.kontak.update`)
 *
 * Aplikasi memakai koneksi yang melewati RLS, jadi lingkup di atas DITEGAKKAN DI SINI (RLS migrasi 066
 * menjaga akses langsung). Data pribadi: tidak dikirim ke AI dan tidak disalin ke audit_log.
 */

import type { Konteks } from '@/lib/auth/guard';
import { can, lingkupUntuk } from '@/lib/auth/permissions';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import type { KontakDarurat } from '@/lib/pengurus/skema-kontak';

export { normalkanNomor, SkemaKontakDarurat, type KontakDarurat } from '@/lib/pengurus/skema-kontak';

if (typeof window !== 'undefined') {
  throw new Error('lib/pengurus/kontak-darurat.ts adalah modul server-only.');
}

/** Departemen yang dipimpin pengguna (KADEPT) pada periode konteks. */
async function departemenDipimpin(konteks: Konteks): Promise<string[]> {
  if (!konteks.roles.includes('KADEPT')) return [];
  const r = await db.user_role.findMany({
    where: { user_id: konteks.sesi.userId, periode_id: konteks.periodeId, role: 'KADEPT', departemen_id: { not: null } },
    select: { departemen_id: true },
  });
  return r.map((x) => x.departemen_id).filter((x): x is string => x !== null);
}

/** Boleh melihat kolom kontak darurat sama sekali (untuk orang lain)? */
export function bisaBacaKontakOrangLain(konteks: Konteks): boolean {
  return can(konteks.roles, 'pengurus.kontak.read');
}

/**
 * Kontak darurat untuk daftar pengurus yang diminta, sudah disaring lingkup pembaca.
 * Baris yang tidak boleh dibaca tidak muncul di hasil.
 */
export async function bacaKontakDarurat(konteks: Konteks, pengurusIds: string[]): Promise<Record<string, KontakDarurat>> {
  if (pengurusIds.length === 0) return {};
  const lingkup = lingkupUntuk(konteks.roles, 'pengurus.kontak.read');
  const semua = can(konteks.roles, 'pengurus.kontak.read') && lingkup === null;
  const dipimpin = semua ? [] : await departemenDipimpin(konteks);
  const baris = await db.$queryRaw<
    { pengurus_id: string; nomor: string; nomor_2: string | null; nama_hubungan: string; departemen_id: string | null; user_id: string | null }[]
  >`
    SELECT k.pengurus_id::text, k.nomor, k.nomor_2, k.nama_hubungan, p.departemen_id::text, p.user_id::text
    FROM pengurus_kontak_darurat k JOIN pengurus p ON p.id = k.pengurus_id
    WHERE k.pengurus_id = ANY(${pengurusIds}::uuid[])
  `;
  const hasil: Record<string, KontakDarurat> = {};
  for (const b of baris) {
    const boleh =
      semua ||
      b.user_id === konteks.sesi.userId ||
      (b.departemen_id !== null && dipimpin.includes(b.departemen_id));
    if (boleh) hasil[b.pengurus_id] = { nomor: b.nomor, nomor_2: b.nomor_2, nama_hubungan: b.nama_hubungan };
  }
  return hasil;
}

/** Menyimpan (atau menghapus bila `null`) kontak darurat satu pengurus. Pemanggil sudah memeriksa izin tulis. */
export async function simpanKontakDarurat(tx: TxKlien, pengurusId: string, kontak: KontakDarurat | null): Promise<void> {
  if (kontak === null) {
    await tx.$executeRaw`DELETE FROM pengurus_kontak_darurat WHERE pengurus_id = ${pengurusId}::uuid`;
    return;
  }
  await tx.$executeRaw`
    INSERT INTO pengurus_kontak_darurat (pengurus_id, nomor, nomor_2, nama_hubungan)
    VALUES (${pengurusId}::uuid, ${kontak.nomor}, ${kontak.nomor_2}, ${kontak.nama_hubungan})
    ON CONFLICT (pengurus_id) DO UPDATE
      SET nomor = EXCLUDED.nomor, nomor_2 = EXCLUDED.nomor_2, nama_hubungan = EXCLUDED.nama_hubungan, diubah_at = now()
  `;
}
