/**
 * Data Aspirasi Departemen Internal (ADR-066). SERVER-ONLY.
 *
 * - Dikirim lewat form publik `/aspirasi` tanpa akun. Pengirim anonim; kontak opsional.
 * - Isi, kontak, dan catatan tindak lanjut disandikan (`sandi.ts`) sebelum menyentuh database.
 * - Hanya Kadept Internal dan Ketua yang membaca. Tidak dikirim ke AI mana pun.
 * - Tabel tanpa trigger audit; perubahan status dicatat di sini ke audit_log TANPA isi.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';

import { bacaAspirasi } from '../akses';
import { subjekDari, type Hasil } from '../konteks';
import { bukaSandi, sandikan, sandiSiap } from './sandi';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/internal/aspirasi.ts adalah modul server-only.');

export const KATEGORI_ASPIRASI = [
  'AKADEMIK',
  'FASILITAS',
  'ORGANISASI',
  'KEMAHASISWAAN',
  'UMUM',
] as const;
export const STATUS_ASPIRASI = ['BARU', 'DIBACA', 'DITINDAKLANJUTI', 'SELESAI'] as const;
export type KategoriAspirasi = (typeof KATEGORI_ASPIRASI)[number];
export type StatusAspirasi = (typeof STATUS_ASPIRASI)[number];

export const LABEL_KATEGORI: Record<KategoriAspirasi, string> = {
  AKADEMIK: 'Akademik dan perkuliahan',
  FASILITAS: 'Fasilitas kampus',
  ORGANISASI: 'Himpunan dan kepengurusan',
  KEMAHASISWAAN: 'Kemahasiswaan',
  UMUM: 'Lainnya',
};

export const SkemaKirimAspirasi = z.object({
  isi: z
    .string()
    .trim()
    .min(10, 'Tuliskan aspirasi minimal 10 karakter.')
    .max(5000, 'Aspirasi maksimal 5000 karakter.'),
  kategori: z.enum(KATEGORI_ASPIRASI).default('UMUM'),
  kontak: z
    .string()
    .trim()
    .max(200, 'Kontak maksimal 200 karakter.')
    .optional()
    .transform((v) => (v ? v : null)),
});

export const SkemaUbahAspirasi = z.object({
  status: z.enum(STATUS_ASPIRASI),
  catatan: z.string().trim().max(2000, 'Catatan maksimal 2000 karakter.').default(''),
});

/** Form publik: periode aktif + kesiapan kunci. */
export async function keadaanFormAspirasi(): Promise<{ buka: boolean; alasan?: string }> {
  if (!sandiSiap())
    return { buka: false, alasan: 'Form aspirasi sedang disiapkan. Coba lagi nanti.' };
  const aktif = await db.periode.findFirst({ where: { status: 'AKTIF' }, select: { id: true } });
  return aktif
    ? { buka: true }
    : { buka: false, alasan: 'Belum ada periode kepengurusan yang aktif.' };
}

export async function kirimAspirasi(tx: TxKlien, masukan: unknown): Promise<Hasil<{ id: string }>> {
  if (!sandiSiap())
    return {
      ok: false,
      kode: 'BELUM_SIAP',
      pesan: 'Form aspirasi sedang disiapkan. Coba lagi nanti.',
    };
  const p = SkemaKirimAspirasi.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Aspirasi tidak valid.',
    };
  const [periode] = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  if (!periode)
    return { ok: false, kode: 'BELUM_SIAP', pesan: 'Belum ada periode kepengurusan yang aktif.' };
  const [baris] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO aspirasi (periode_id, isi_sandi, kontak_sandi, kategori)
    VALUES (${periode.id}::uuid, ${sandikan(p.data.isi)}, ${p.data.kontak ? sandikan(p.data.kontak) : null}, ${p.data.kategori})
    RETURNING id::text`;
  return { ok: true, nilai: { id: baris!.id } };
}

export interface Aspirasi {
  id: string;
  isi: string;
  kontak: string | null;
  kategori: KategoriAspirasi;
  status: StatusAspirasi;
  catatan: string;
  created_at: string;
  /** Sandi tidak bisa dibuka (kunci berganti atau data rusak). */
  rusak: boolean;
}

/** Aspirasi periode `periodeId` untuk pembaca sah; `null` = tidak berhak. */
export async function daftarAspirasi(
  konteks: Konteks,
  periodeId: string,
): Promise<Aspirasi[] | null> {
  if (!bacaAspirasi(await subjekDari(konteks))) return null;
  const baris = await db.$queryRaw<
    {
      id: string;
      isi_sandi: string;
      kontak_sandi: string | null;
      catatan_sandi: string | null;
      kategori: KategoriAspirasi;
      status: StatusAspirasi;
      created_at: Date;
    }[]
  >`
    SELECT id::text, isi_sandi, kontak_sandi, catatan_sandi, kategori, status, created_at
    FROM aspirasi WHERE periode_id = ${periodeId}::uuid
    ORDER BY (status = 'BARU') DESC, created_at DESC
    LIMIT 500`;
  return baris.map((b) => {
    const isi = bukaSandi(b.isi_sandi);
    return {
      id: b.id,
      isi: isi ?? '',
      kontak: b.kontak_sandi ? bukaSandi(b.kontak_sandi) : null,
      kategori: b.kategori,
      status: b.status,
      catatan: b.catatan_sandi ? (bukaSandi(b.catatan_sandi) ?? '') : '',
      created_at: b.created_at.toISOString(),
      rusak: isi === null,
    };
  });
}

/** Nama yang saat ini dapat membaca aspirasi, untuk transparansi (pembaca melihat siapa saja). */
export async function pembacaAspirasi(
  periodeId: string,
): Promise<{ nama: string; peran: string }[]> {
  return db.$queryRaw<{ nama: string; peran: string }[]>`
    SELECT DISTINCT u.nama_lengkap AS nama,
           CASE WHEN ur.role = 'KETUA' THEN 'Ketua Himpunan' ELSE 'Kepala Departemen Internal' END AS peran
    FROM user_role ur
    JOIN app_user u ON u.id = ur.user_id AND u.is_active
    LEFT JOIN departemen d ON d.id = ur.departemen_id
    WHERE ur.periode_id = ${periodeId}::uuid
      AND (ur.role = 'KETUA' OR (ur.role = 'KADEPT' AND d.kode = 'INT'))
    ORDER BY peran DESC, nama`;
}

export async function ubahAspirasi(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
  masukan: unknown,
): Promise<Hasil<{ status: StatusAspirasi }>> {
  if (!bacaAspirasi(await subjekDari(konteks)))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya Kadept Internal dan Ketua yang dapat mengelola aspirasi.',
    };
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Aspirasi tidak ditemukan.' };
  const p = SkemaUbahAspirasi.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Perubahan tidak valid.',
    };
  const [lama] = await tx.$queryRaw<{ status: string }[]>`
    SELECT status FROM aspirasi WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!lama)
    return {
      ok: false,
      kode: 'TIDAK_DITEMUKAN',
      pesan: 'Aspirasi tidak ditemukan di periode ini.',
    };
  await tx.$executeRaw`
    UPDATE aspirasi SET status = ${p.data.status}, catatan_sandi = ${p.data.catatan ? sandikan(p.data.catatan) : null}
    WHERE id = ${id}::uuid`;
  // Jejak tanpa isi (INV-07 dengan pengecualian ADR-066): siapa mengubah status apa, kapan.
  await tx.$executeRaw`
    INSERT INTO audit_log (user_id, periode_id, aksi, entitas, entitas_id, nilai_lama, nilai_baru, ip_address, user_agent)
    VALUES (${konteks.sesi.userId}::uuid, ${konteks.periodeId}::uuid, 'UPDATE', 'aspirasi', ${id},
            ${JSON.stringify({ status: lama.status })}::jsonb, ${JSON.stringify({ status: p.data.status })}::jsonb,
            NULLIF(current_setting('app.ip', true), '')::inet, NULLIF(current_setting('app.user_agent', true), ''))`;
  return { ok: true, nilai: { status: p.data.status } };
}
