/**
 * Isu nasional untuk bahan kajian Kaderisasi (ADR-068). SERVER-ONLY.
 *
 * Sumber: umpan RSS resmi media nasional (daftar tetap di bawah, bukan URL dari pengguna, sehingga
 * tidak membuka celah SSRF). Hasil di-cache 30 menit per sumber. Pengurus menyimpan berita yang
 * layak dikaji ke `bahan_isu`. Tidak ada data pribadi yang keluar dari aplikasi.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';

import { gabungUmpan, type BeritaRss, type SumberRss, type UmpanRss } from '@/lib/radar/rss';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kaderisasi/isu.ts adalah modul server-only.');

export const SUMBER_ISU: readonly SumberRss[] = [
  { kode: 'antara', nama: 'Antara', url: 'https://www.antaranews.com/rss/terkini.xml' },
  {
    kode: 'antara-politik',
    nama: 'Antara Politik',
    url: 'https://www.antaranews.com/rss/politik.xml',
  },
  { kode: 'cnn', nama: 'CNN Indonesia', url: 'https://www.cnnindonesia.com/nasional/rss' },
  { kode: 'tempo', nama: 'Tempo', url: 'https://rss.tempo.co/nasional' },
  { kode: 'detik', nama: 'detikNews', url: 'https://news.detik.com/berita/rss' },
  { kode: 'republika', nama: 'Republika', url: 'https://www.republika.co.id/rss' },
];

export type BeritaIsu = BeritaRss;
export type UmpanIsu = UmpanRss;

/** Gabungan semua sumber, terbaru dulu, judul kembar (beda media) dirapatkan. */
export async function umpanIsu(konteks: Konteks): Promise<UmpanIsu | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  return gabungUmpan(SUMBER_ISU);
}

// ---------------------------------------------------------------------------
// Bahan isu tersimpan
// ---------------------------------------------------------------------------

export const SkemaBahanIsu = z.object({
  judul: z.string().trim().min(3, 'Judul berita kosong.').max(500),
  tautan: z
    .string()
    .trim()
    .max(1000)
    .regex(/^https?:\/\//i, 'Tautan berita harus diawali http:// atau https://.'),
  sumber: z.string().trim().max(100).default(''),
  terbit: z.iso.datetime().nullable().optional().default(null),
  catatan: z.string().trim().max(2000).default(''),
});

export interface BahanIsu {
  id: string;
  judul: string;
  tautan: string;
  sumber: string;
  terbit: string | null;
  catatan: string;
  penyimpan: string | null;
  created_at: string;
}

export async function daftarBahanIsu(konteks: Konteks): Promise<BahanIsu[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  const baris = await db.$queryRaw<
    (Omit<BahanIsu, 'terbit' | 'created_at'> & { terbit: Date | null; created_at: Date })[]
  >`
    SELECT b.id::text, b.judul, b.tautan, b.sumber, b.terbit, b.catatan, u.nama_lengkap AS penyimpan, b.created_at
    FROM bahan_isu b LEFT JOIN app_user u ON u.id = b.dibuat_oleh
    WHERE b.periode_id = ${konteks.periodeId}::uuid
    ORDER BY b.created_at DESC
    LIMIT 300`;
  return baris.map((b) => ({
    ...b,
    terbit: b.terbit?.toISOString() ?? null,
    created_at: b.created_at.toISOString(),
  }));
}

export async function simpanBahanIsu(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya pengurus Departemen Kaderisasi yang menyimpan bahan isu.',
    };
  const p = SkemaBahanIsu.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO bahan_isu (periode_id, judul, tautan, sumber, terbit, catatan, dibuat_oleh)
    VALUES (${konteks.periodeId}::uuid, ${p.data.judul}, ${p.data.tautan}, ${p.data.sumber},
            ${p.data.terbit}::timestamptz, ${p.data.catatan}, ${konteks.sesi.userId}::uuid)
    ON CONFLICT (periode_id, tautan) DO NOTHING
    RETURNING id::text`;
  if (!b)
    return { ok: false, kode: 'DUPLIKAT', pesan: 'Berita ini sudah disimpan sebagai bahan isu.' };
  return { ok: true, nilai: { id: b.id } };
}

export async function hapusBahanIsu(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD') || !z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Bahan isu tidak ditemukan.' };
  const n = await tx.$executeRaw`
    DELETE FROM bahan_isu WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Bahan isu tidak ditemukan.' };
}
