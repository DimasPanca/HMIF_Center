/**
 * Arsip proposal Departemen Eksternal: sponsor, studi banding, company visit (ADR-067). SERVER-ONLY.
 * Berkas PDF atau DOCX ≤ 15 MB, jenis dicek dari magic bytes, disimpan privat.
 */

import { randomUUID } from 'node:crypto';

import { fileTypeFromBuffer } from 'file-type';
import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import { storage } from '@/lib/storage';
import { keys } from '@/lib/storage/keys';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/eksternal/arsip.ts adalah modul server-only.');

export const MAKS_ARSIP = 15 * 1024 * 1024;
export const JENIS_ARSIP = ['SPONSOR', 'STUDI_BANDING', 'COMPANY_VISIT'] as const;
export type JenisArsip = (typeof JENIS_ARSIP)[number];

const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;

export const SkemaArsip = z.object({
  jenis: z.enum(JENIS_ARSIP),
  judul: z.string().trim().min(3, 'Isi judul proposal.').max(300),
  tujuan: z.string().trim().max(300).default(''),
  tanggal: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
});

export interface Arsip {
  id: string;
  jenis: JenisArsip;
  judul: string;
  tujuan: string;
  tanggal: string | null;
  nama_berkas: string;
  ukuran: number;
  pengunggah: string | null;
  created_at: string;
}

/** Jenis berkas dari isinya. DOCX adalah ZIP; dibedakan dari ZIP biasa lewat [Content_Types].xml + word/. */
export async function jenisBerkas(isi: Buffer): Promise<'pdf' | 'docx' | null> {
  const t = await fileTypeFromBuffer(isi);
  if (t?.mime === MIME.pdf) return 'pdf';
  if (t?.ext === 'docx') return 'docx';
  if (t?.mime === 'application/zip' && isi.includes('[Content_Types].xml') && isi.includes('word/'))
    return 'docx';
  return null;
}

export async function daftarArsip(konteks: Konteks): Promise<Arsip[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'EKS')) return null;
  const baris = await db.$queryRaw<
    (Omit<Arsip, 'tanggal' | 'created_at'> & { tanggal: Date | null; created_at: Date })[]
  >`
    SELECT a.id::text, a.jenis, a.judul, a.tujuan, a.tanggal, a.nama_berkas, a.ukuran, u.nama_lengkap AS pengunggah, a.created_at
    FROM arsip_proposal a LEFT JOIN app_user u ON u.id = a.dibuat_oleh
    ORDER BY a.created_at DESC
    LIMIT 500`;
  return baris.map((b) => ({
    ...b,
    tanggal: b.tanggal ? b.tanggal.toISOString().slice(0, 10) : null,
    created_at: b.created_at.toISOString(),
  }));
}

export async function unggahArsip(
  jalankan: <T>(fn: (tx: TxKlien) => Promise<T>) => Promise<T>,
  konteks: Konteks,
  masukan: unknown,
  berkas: { isi: Buffer; nama: string } | null,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'EKS'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya pengurus Departemen Eksternal yang mengunggah arsip.',
    };
  const p = SkemaArsip.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  if (!berkas || berkas.isi.length === 0)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Pilih berkas proposal (PDF atau DOCX).' };
  if (berkas.isi.length > MAKS_ARSIP)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas maksimal 15 MB.' };
  const ext = await jenisBerkas(berkas.isi);
  if (!ext)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas harus PDF atau Word (.docx).' };

  const id = randomUUID();
  const key = keys.arsipProposal(id, ext);
  const nama =
    berkas.nama.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 255) || `proposal.${ext}`;
  await storage.put(key, berkas.isi, MIME[ext]);
  try {
    await jalankan(
      (tx) =>
        tx.$executeRaw`
        INSERT INTO arsip_proposal (id, periode_id, jenis, judul, tujuan, tanggal, storage_key, mime, ukuran, nama_berkas, dibuat_oleh)
        VALUES (${id}::uuid, ${konteks.periodeId}::uuid, ${p.data.jenis}, ${p.data.judul}, ${p.data.tujuan}, ${p.data.tanggal}::date,
                ${key}, ${MIME[ext]}, ${berkas.isi.length}, ${nama}, ${konteks.sesi.userId}::uuid)`,
    );
  } catch (e) {
    await storage.delete(key).catch(() => undefined);
    throw e;
  }
  return { ok: true, nilai: { id } };
}

/** Berkas untuk pembaca ruang Eksternal; null = tidak ada / tidak berhak (dijawab 404). */
export async function ambilArsip(
  konteks: Konteks,
  id: string,
): Promise<{ isi: Buffer; mime: string; nama: string } | null> {
  if (!z.uuid().safeParse(id).success || !bacaRuang(await subjekDari(konteks), 'EKS')) return null;
  const [a] = await db.$queryRaw<{ storage_key: string; mime: string; nama_berkas: string }[]>`
    SELECT storage_key, mime, nama_berkas FROM arsip_proposal WHERE id = ${id}::uuid`;
  if (!a) return null;
  return { isi: await storage.get(a.storage_key), mime: a.mime, nama: a.nama_berkas };
}

export async function hapusArsip(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'EKS'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya pengurus Departemen Eksternal yang menghapus arsip.',
    };
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Arsip tidak ditemukan.' };
  const [a] = await tx.$queryRaw<{ storage_key: string }[]>`
    DELETE FROM arsip_proposal WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid RETURNING storage_key`;
  if (!a)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Arsip tidak ditemukan di periode ini.' };
  await storage.delete(a.storage_key).catch(() => undefined);
  return { ok: true, nilai: null };
}
