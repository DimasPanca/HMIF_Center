/**
 * Arsip kajian Departemen Kaderisasi (ADR-068). SERVER-ONLY.
 * Satu kajian = judul + topik + ringkasan, dengan berkas PDF/DOCX ≤ 15 MB dan/atau tautan.
 */

import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import { storage } from '@/lib/storage';
import { keys } from '@/lib/storage/keys';

import { anggotaDept, bacaRuang } from '../akses';
import { jenisBerkas, MAKS_ARSIP } from '../eksternal/arsip';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kaderisasi/kajian.ts adalah modul server-only.');

const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;

const tanggalOpsional = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal tidak valid.')
  .optional()
  .or(z.literal(''))
  .transform((v) => (v ? v : null));

export const SkemaKajian = z.object({
  judul: z.string().trim().min(3, 'Isi judul kajian.').max(300),
  topik: z.string().trim().max(200).default(''),
  ringkasan: z.string().trim().max(5000).default(''),
  tanggal: tanggalOpsional,
  tautan: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null))
    .refine(
      (v) => v === null || /^https?:\/\//i.test(v),
      'Tautan harus diawali http:// atau https://.',
    ),
});

export interface Kajian {
  id: string;
  judul: string;
  topik: string;
  ringkasan: string;
  tanggal: string | null;
  tautan: string | null;
  nama_berkas: string | null;
  ukuran: number | null;
  penulis: string | null;
  periode: string;
  aktif: boolean;
  created_at: string;
}

/** Semua kajian lintas periode (arsip read-only untuk periode lampau, INV-08). */
export async function daftarKajian(konteks: Konteks): Promise<Kajian[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  const baris = await db.$queryRaw<
    (Omit<Kajian, 'tanggal' | 'created_at' | 'aktif'> & {
      tanggal: Date | null;
      created_at: Date;
      periode_id: string;
    })[]
  >`
    SELECT k.id::text, k.judul, k.topik, k.ringkasan, k.tanggal, k.tautan, k.nama_berkas, k.ukuran,
           u.nama_lengkap AS penulis, p.nama AS periode, k.periode_id::text, k.created_at
    FROM arsip_kajian k
    JOIN periode p ON p.id = k.periode_id
    LEFT JOIN app_user u ON u.id = k.dibuat_oleh
    ORDER BY COALESCE(k.tanggal, k.created_at::date) DESC, k.created_at DESC
    LIMIT 500`;
  return baris.map(({ periode_id, ...b }) => ({
    ...b,
    tanggal: b.tanggal ? b.tanggal.toISOString().slice(0, 10) : null,
    created_at: b.created_at.toISOString(),
    aktif: periode_id === konteks.periodeId,
  }));
}

export async function simpanKajian(
  jalankan: <T>(fn: (tx: TxKlien) => Promise<T>) => Promise<T>,
  konteks: Konteks,
  masukan: unknown,
  berkas: { isi: Buffer; nama: string } | null,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya pengurus Departemen Kaderisasi yang menambah arsip kajian.',
    };
  const p = SkemaKajian.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  if (!berkas && !p.data.tautan && !p.data.ringkasan)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: 'Lampirkan berkas kajian, tautan, atau tulis ringkasannya.',
    };

  const id = randomUUID();
  let simpanan: { key: string; mime: string; ukuran: number; nama: string } | null = null;
  if (berkas) {
    if (berkas.isi.length > MAKS_ARSIP)
      return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas maksimal 15 MB.' };
    const ext = await jenisBerkas(berkas.isi);
    if (!ext)
      return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas harus PDF atau Word (.docx).' };
    simpanan = {
      key: keys.arsipKajian(id, ext),
      mime: MIME[ext],
      ukuran: berkas.isi.length,
      nama:
        berkas.nama.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 255) || `kajian.${ext}`,
    };
    await storage.put(simpanan.key, berkas.isi, simpanan.mime);
  }
  try {
    await jalankan(
      (tx) =>
        tx.$executeRaw`
        INSERT INTO arsip_kajian (id, periode_id, judul, topik, ringkasan, tanggal, tautan, storage_key, mime, ukuran, nama_berkas, dibuat_oleh)
        VALUES (${id}::uuid, ${konteks.periodeId}::uuid, ${p.data.judul}, ${p.data.topik}, ${p.data.ringkasan},
                ${p.data.tanggal}::date, ${p.data.tautan}, ${simpanan?.key ?? null}, ${simpanan?.mime ?? null},
                ${simpanan?.ukuran ?? null}::int, ${simpanan?.nama ?? null}, ${konteks.sesi.userId}::uuid)`,
    );
  } catch (e) {
    if (simpanan) await storage.delete(simpanan.key).catch(() => undefined);
    throw e;
  }
  return { ok: true, nilai: { id } };
}

export async function ambilBerkasKajian(
  konteks: Konteks,
  id: string,
): Promise<{ isi: Buffer; mime: string; nama: string } | null> {
  if (!z.uuid().safeParse(id).success || !bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  const [k] = await db.$queryRaw<
    { storage_key: string | null; mime: string | null; nama_berkas: string | null }[]
  >`SELECT storage_key, mime, nama_berkas FROM arsip_kajian WHERE id = ${id}::uuid`;
  if (!k?.storage_key || !k.mime) return null;
  return {
    isi: await storage.get(k.storage_key),
    mime: k.mime,
    nama: k.nama_berkas ?? 'kajian',
  };
}

export async function hapusKajian(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya pengurus Departemen Kaderisasi yang menghapus arsip kajian.',
    };
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Kajian tidak ditemukan.' };
  const [k] = await tx.$queryRaw<{ storage_key: string | null }[]>`
    DELETE FROM arsip_kajian WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid RETURNING storage_key`;
  if (!k)
    return {
      ok: false,
      kode: 'TIDAK_DITEMUKAN',
      pesan: 'Kajian tidak ditemukan di periode ini. Kajian periode lampau hanya bisa dibaca.',
    };
  if (k.storage_key) await storage.delete(k.storage_key).catch(() => undefined);
  return { ok: true, nilai: null };
}

export interface FormKajian {
  id: string;
  judul: string;
  status: string;
  responden: number;
  pembuat: string | null;
}

/** Form survei kategori KAJIAN di periode aktif (dibuat lewat form builder). */
export async function daftarFormKajian(konteks: Konteks): Promise<FormKajian[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  return db.$queryRaw<FormKajian[]>`
    SELECT f.id::text, f.judul, f.status, u.nama_lengkap AS pembuat,
           (SELECT count(*)::int FROM form_respons r WHERE r.form_id = f.id) AS responden
    FROM form f LEFT JOIN app_user u ON u.id = f.dibuat_oleh
    WHERE f.kategori = 'KAJIAN' AND f.periode_id = ${konteks.periodeId}::uuid
    ORDER BY f.created_at DESC
    LIMIT 100`;
}
