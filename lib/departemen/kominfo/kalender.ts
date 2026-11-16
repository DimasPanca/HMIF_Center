/**
 * Kalender hari penting (ADR-070). SERVER-ONLY. Dibaca semua pengurus aktif, ditulis Kominfo.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';

import { anggotaDept } from '../akses';
import { subjekDari, type Hasil } from '../konteks';
import { JENIS_HARI, type HariPenting } from './kalender-murni';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kominfo/kalender.ts adalah modul server-only.');

export const SkemaHari = z.object({
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Isi tanggal.'),
  berulang: z.boolean().default(false),
  nama: z.string().trim().min(3, 'Isi nama hari.').max(200),
  jenis: z.enum(JENIS_HARI, { error: 'Pilih jenis hari.' }),
  catatan: z.string().trim().max(500).default(''),
  sumber: z.string().trim().max(200).default(''),
});

export async function daftarHariPenting(konteks: Konteks): Promise<HariPenting[]> {
  if (!konteks.roles.length) return [];
  const baris = await db.$queryRaw<(Omit<HariPenting, 'tanggal'> & { tanggal: Date })[]>`
    SELECT id::text, tanggal, berulang, nama, jenis, catatan, sumber FROM hari_penting ORDER BY tanggal`;
  return baris.map((b) => ({ ...b, tanggal: b.tanggal.toISOString().slice(0, 10) }));
}

const tolak = {
  ok: false as const,
  kode: 'DILARANG' as const,
  pesan: 'Hanya pengurus Kominfo yang mengubah kalender.',
};

export async function simpanHari(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
  id?: string,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'KOMINFO')) return tolak;
  const p = SkemaHari.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const d = p.data;
  // Entri berulang disimpan dengan tahun penanda 2000 (kabisat) supaya unik per bulan-hari.
  const tanggal = d.berulang ? `2000${d.tanggal.slice(4)}` : d.tanggal;
  const [kembar] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text FROM hari_penting WHERE tanggal = ${tanggal}::date AND lower(nama) = lower(${d.nama})`;
  if (kembar && kembar.id !== id)
    return { ok: false, kode: 'DUPLIKAT', pesan: 'Hari dengan nama dan tanggal itu sudah ada.' };
  if (id) {
    if (!z.uuid().safeParse(id).success)
      return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Hari tidak ditemukan.' };
    const n = await tx.$executeRaw`
      UPDATE hari_penting SET tanggal = ${tanggal}::date, berulang = ${d.berulang}, nama = ${d.nama},
        jenis = ${d.jenis}, catatan = ${d.catatan}, sumber = ${d.sumber}
      WHERE id = ${id}::uuid`;
    return n
      ? { ok: true, nilai: { id } }
      : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Hari tidak ditemukan.' };
  }
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO hari_penting (tanggal, berulang, nama, jenis, catatan, sumber, dibuat_oleh)
    VALUES (${tanggal}::date, ${d.berulang}, ${d.nama}, ${d.jenis}, ${d.catatan}, ${d.sumber}, ${konteks.sesi.userId}::uuid)
    RETURNING id::text`;
  return { ok: true, nilai: { id: b!.id } };
}

export async function hapusHari(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'KOMINFO')) return tolak;
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Hari tidak ditemukan.' };
  const n = await tx.$executeRaw`DELETE FROM hari_penting WHERE id = ${id}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Hari tidak ditemukan.' };
}
