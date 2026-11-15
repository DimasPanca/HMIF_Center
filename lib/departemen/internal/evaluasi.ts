/**
 * Evaluasi rapat (Departemen Internal, ADR-066). SERVER-ONLY.
 * Anggota Internal mengisi; tabelnya: departemen, tempat & tanggal rapat, poin, catatan evaluasi.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';

import { anggotaDept, bacaRuang, kadeptDept } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/internal/evaluasi.ts adalah modul server-only.');

export const SkemaEvaluasi = z.object({
  departemen_id: z.uuid('Pilih departemen yang rapatnya dievaluasi.'),
  tempat: z.string().trim().min(2, 'Isi tempat rapat.').max(200),
  tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Isi tanggal rapat.'),
  poin: z.string().trim().min(3, 'Tuliskan poin yang ingin disampaikan.').max(5000),
  catatan: z.string().trim().max(5000).default(''),
});

export interface Evaluasi {
  id: string;
  departemen: string;
  departemen_id: string;
  tempat: string;
  tanggal: string;
  poin: string;
  catatan: string;
  pengisi: string;
  bolehHapus: boolean;
}

export async function daftarEvaluasi(
  konteks: Konteks,
  periodeId: string,
): Promise<Evaluasi[] | null> {
  const subjek = await subjekDari(konteks);
  if (!bacaRuang(subjek, 'INT')) return null;
  const kadept = kadeptDept(subjek, 'INT');
  const baris = await db.$queryRaw<
    {
      id: string;
      departemen: string;
      departemen_id: string;
      tempat: string;
      tanggal: Date;
      poin: string;
      catatan: string;
      pengisi: string;
      dibuat_oleh: string;
    }[]
  >`
    SELECT e.id::text, d.nama AS departemen, d.id::text AS departemen_id, e.tempat, e.tanggal, e.poin, e.catatan,
           u.nama_lengkap AS pengisi, e.dibuat_oleh::text
    FROM evaluasi_rapat e
    JOIN departemen d ON d.id = e.departemen_id
    JOIN app_user u ON u.id = e.dibuat_oleh
    WHERE e.periode_id = ${periodeId}::uuid
    ORDER BY e.tanggal DESC, e.created_at DESC
    LIMIT 500`;
  return baris.map((b) => ({
    ...b,
    tanggal: b.tanggal.toISOString().slice(0, 10),
    bolehHapus:
      konteks.periodeId === periodeId && (kadept || b.dibuat_oleh === konteks.sesi.userId),
  }));
}

export async function buatEvaluasi(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'INT'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya anggota Departemen Internal yang mengisi evaluasi rapat.',
    };
  const p = SkemaEvaluasi.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO evaluasi_rapat (periode_id, departemen_id, tempat, tanggal, poin, catatan, dibuat_oleh)
    VALUES (${konteks.periodeId}::uuid, ${p.data.departemen_id}::uuid, ${p.data.tempat}, ${p.data.tanggal}::date,
            ${p.data.poin}, ${p.data.catatan}, ${konteks.sesi.userId}::uuid)
    RETURNING id::text`;
  return { ok: true, nilai: { id: b!.id } };
}

export async function hapusEvaluasi(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
): Promise<Hasil<null>> {
  const subjek = await subjekDari(konteks);
  if (!anggotaDept(subjek, 'INT') || !z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Evaluasi tidak ditemukan.' };
  const n = kadeptDept(subjek, 'INT')
    ? await tx.$executeRaw`DELETE FROM evaluasi_rapat WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`
    : await tx.$executeRaw`DELETE FROM evaluasi_rapat WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid AND dibuat_oleh = ${konteks.sesi.userId}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : {
        ok: false,
        kode: 'TIDAK_DITEMUKAN',
        pesan: 'Evaluasi tidak ditemukan atau bukan milik Anda.',
      };
}
