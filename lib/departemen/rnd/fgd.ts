/**
 * Topik FGD RnD (ADR-071) dan daftar penyelenggara lomba tepercaya. SERVER-ONLY.
 * Usulan topik berasal dari umpan berita teknologi (sumber sama dengan Kominfo) atau ditulis manual.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import { gabungUmpan, type UmpanRss } from '@/lib/radar/rss';

import { anggotaDept, bacaRuang } from '../akses';
import { SUMBER_TEKNO } from '../kominfo/konten';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/rnd/fgd.ts adalah modul server-only.');

export async function umpanFgd(konteks: Konteks): Promise<UmpanRss | null> {
  if (!bacaRuang(await subjekDari(konteks), 'RND')) return null;
  return gabungUmpan(SUMBER_TEKNO, 300);
}

const urlOpsional = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .nullable()
  .or(z.literal(''))
  .transform((v) => (v ? v : null))
  .refine(
    (v) => v === null || /^https?:\/\//i.test(v),
    'Tautan harus diawali http:// atau https://.',
  );

const tanggalOpsional = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .nullable()
  .or(z.literal(''))
  .transform((v) => (v ? v : null));

export const STATUS_FGD = ['USULAN', 'DIPILIH', 'TERLAKSANA', 'BATAL'] as const;

export const SkemaTopik = z
  .object({
    judul: z.string().trim().min(3, 'Isi judul topik.').max(300),
    latar: z.string().trim().max(3000).default(''),
    sumber_tautan: urlOpsional,
    sumber: z.string().trim().max(100).default(''),
    status: z.enum(STATUS_FGD).default('USULAN'),
    tanggal_fgd: tanggalOpsional,
    narasumber: z.string().trim().max(300).default(''),
    hasil: z.string().trim().max(3000).default(''),
  })
  .superRefine((d, ctx) => {
    if (d.status === 'TERLAKSANA' && !d.tanggal_fgd)
      ctx.addIssue({
        code: 'custom',
        path: ['tanggal_fgd'],
        message: 'Isi tanggal pelaksanaan FGD.',
      });
  });

export interface TopikFgd {
  id: string;
  judul: string;
  latar: string;
  sumber_tautan: string | null;
  sumber: string;
  status: (typeof STATUS_FGD)[number];
  tanggal_fgd: string | null;
  narasumber: string;
  hasil: string;
  pengusul: string | null;
}

export async function daftarTopik(konteks: Konteks): Promise<TopikFgd[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'RND')) return null;
  const baris = await db.$queryRaw<
    (Omit<TopikFgd, 'tanggal_fgd'> & { tanggal_fgd: Date | null })[]
  >`
    SELECT t.id::text, t.judul, t.latar, t.sumber_tautan, t.sumber, t.status, t.tanggal_fgd, t.narasumber, t.hasil,
           u.nama_lengkap AS pengusul
    FROM topik_fgd t LEFT JOIN app_user u ON u.id = t.dibuat_oleh
    WHERE t.periode_id = ${konteks.periodeId}::uuid
    ORDER BY t.tanggal_fgd NULLS LAST, t.created_at DESC
    LIMIT 300`;
  return baris.map((b) => ({
    ...b,
    tanggal_fgd: b.tanggal_fgd ? b.tanggal_fgd.toISOString().slice(0, 10) : null,
  }));
}

const tolakFgd = {
  ok: false as const,
  kode: 'DILARANG' as const,
  pesan: 'Hanya pengurus RnD yang mengubah topik FGD.',
};

export async function simpanTopik(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
  id?: string,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'RND')) return tolakFgd;
  const p = SkemaTopik.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const d = p.data;
  if (id) {
    if (!z.uuid().safeParse(id).success)
      return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Topik tidak ditemukan.' };
    const n = await tx.$executeRaw`
      UPDATE topik_fgd SET judul = ${d.judul}, latar = ${d.latar}, sumber_tautan = ${d.sumber_tautan}, sumber = ${d.sumber},
        status = ${d.status}, tanggal_fgd = ${d.tanggal_fgd}::date, narasumber = ${d.narasumber}, hasil = ${d.hasil}
      WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
    return n
      ? { ok: true, nilai: { id } }
      : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Topik tidak ditemukan.' };
  }
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO topik_fgd (periode_id, judul, latar, sumber_tautan, sumber, status, tanggal_fgd, narasumber, hasil, dibuat_oleh)
    VALUES (${konteks.periodeId}::uuid, ${d.judul}, ${d.latar}, ${d.sumber_tautan}, ${d.sumber}, ${d.status},
            ${d.tanggal_fgd}::date, ${d.narasumber}, ${d.hasil}, ${konteks.sesi.userId}::uuid)
    ON CONFLICT DO NOTHING
    RETURNING id::text`;
  if (!b) return { ok: false, kode: 'DUPLIKAT', pesan: 'Berita ini sudah jadi usulan topik.' };
  return { ok: true, nilai: { id: b.id } };
}

export async function hapusTopik(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'RND')) return tolakFgd;
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Topik tidak ditemukan.' };
  const n =
    await tx.$executeRaw`DELETE FROM topik_fgd WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Topik tidak ditemukan.' };
}

// ---------------------------------------------------------------------------
// Penyelenggara tepercaya
// ---------------------------------------------------------------------------

export const SkemaPenyelenggara = z.object({
  nama: z.string().trim().min(2, 'Isi nama penyelenggara.').max(120),
  kata_kunci: z.string().trim().max(200).default(''),
  bidang: z.string().trim().max(200).default(''),
  situs: urlOpsional,
  catatan: z.string().trim().max(1000).default(''),
});

export interface Penyelenggara {
  id: string;
  nama: string;
  kata_kunci: string;
  bidang: string;
  situs: string | null;
  catatan: string;
}

export async function daftarPenyelenggara(konteks: Konteks): Promise<Penyelenggara[]> {
  if (!konteks.roles.length) return [];
  return db.$queryRaw<Penyelenggara[]>`
    SELECT id::text, nama, kata_kunci, bidang, situs, catatan FROM penyelenggara_tepercaya ORDER BY nama`;
}

const tolakP = {
  ok: false as const,
  kode: 'DILARANG' as const,
  pesan: 'Hanya pengurus RnD yang mengubah daftar penyelenggara.',
};

export async function simpanPenyelenggara(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
  id?: string,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'RND')) return tolakP;
  const p = SkemaPenyelenggara.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const d = p.data;
  const [kembar] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text FROM penyelenggara_tepercaya WHERE lower(nama) = lower(${d.nama})`;
  if (kembar && kembar.id !== id)
    return { ok: false, kode: 'DUPLIKAT', pesan: 'Penyelenggara dengan nama itu sudah ada.' };
  if (id) {
    if (!z.uuid().safeParse(id).success)
      return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Penyelenggara tidak ditemukan.' };
    const n = await tx.$executeRaw`
      UPDATE penyelenggara_tepercaya SET nama = ${d.nama}, kata_kunci = ${d.kata_kunci}, bidang = ${d.bidang},
        situs = ${d.situs}, catatan = ${d.catatan}
      WHERE id = ${id}::uuid`;
    return n
      ? { ok: true, nilai: { id } }
      : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Penyelenggara tidak ditemukan.' };
  }
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO penyelenggara_tepercaya (nama, kata_kunci, bidang, situs, catatan, dibuat_oleh)
    VALUES (${d.nama}, ${d.kata_kunci}, ${d.bidang}, ${d.situs}, ${d.catatan}, ${konteks.sesi.userId}::uuid)
    RETURNING id::text`;
  return { ok: true, nilai: { id: b!.id } };
}

export async function hapusPenyelenggara(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'RND')) return tolakP;
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Penyelenggara tidak ditemukan.' };
  const n = await tx.$executeRaw`DELETE FROM penyelenggara_tepercaya WHERE id = ${id}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Penyelenggara tidak ditemukan.' };
}
