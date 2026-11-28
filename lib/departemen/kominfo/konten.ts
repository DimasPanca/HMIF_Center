/**
 * Ide konten Kominfo (ADR-070). SERVER-ONLY.
 *
 * Umpan berita teknologi dan keamanan siber dari RSS (daftar tetap, lib/radar/rss.ts). Berita yang layak
 * jadi konten disimpan sebagai ide, lalu dijadwalkan dan ditandai terbit. Tidak ada data pribadi di sini.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import { gabungUmpan, type SumberRss, type UmpanRss } from '@/lib/radar/rss';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kominfo/konten.ts adalah modul server-only.');

export const SUMBER_TEKNO: readonly SumberRss[] = [
  { kode: 'antara-tekno', nama: 'Antara Tekno', url: 'https://www.antaranews.com/rss/tekno.xml' },
  {
    kode: 'cnn-tekno',
    nama: 'CNN Indonesia Teknologi',
    url: 'https://www.cnnindonesia.com/teknologi/rss',
  },
  { kode: 'detikinet', nama: 'detikInet', url: 'https://inet.detik.com/rss' },
  { kode: 'tempo-tekno', nama: 'Tempo Tekno', url: 'https://rss.tempo.co/tekno' },
  {
    kode: 'thehackernews',
    nama: 'The Hacker News',
    url: 'https://feeds.feedburner.com/TheHackersNews',
  },
  { kode: 'bleeping', nama: 'BleepingComputer', url: 'https://www.bleepingcomputer.com/feed/' },
  { kode: 'techcrunch', nama: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
];

export async function umpanTeknologi(konteks: Konteks): Promise<UmpanRss | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KOMINFO')) return null;
  return gabungUmpan(SUMBER_TEKNO, 300);
}

export const FORMAT_KONTEN = ['FEED', 'CAROUSEL', 'REELS', 'STORY', 'ARTIKEL'] as const;
export const STATUS_KONTEN = ['IDE', 'DIJADWALKAN', 'TERBIT', 'BATAL'] as const;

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

export const SkemaIde = z
  .object({
    judul: z.string().trim().min(3, 'Isi judul ide konten.').max(300),
    catatan: z.string().trim().max(3000).default(''),
    sumber_tautan: urlOpsional,
    sumber: z.string().trim().max(100).default(''),
    format: z.enum(FORMAT_KONTEN).default('FEED'),
    status: z.enum(STATUS_KONTEN).default('IDE'),
    tanggal_rencana: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable()
      .or(z.literal(''))
      .transform((v) => (v ? v : null)),
    tautan_terbit: urlOpsional,
  })
  .superRefine((d, ctx) => {
    if (d.status === 'DIJADWALKAN' && !d.tanggal_rencana)
      ctx.addIssue({
        code: 'custom',
        path: ['tanggal_rencana'],
        message: 'Isi tanggal rencana tayang.',
      });
  });

export interface IdeKonten {
  id: string;
  judul: string;
  catatan: string;
  sumber_tautan: string | null;
  sumber: string;
  format: (typeof FORMAT_KONTEN)[number];
  status: (typeof STATUS_KONTEN)[number];
  tanggal_rencana: string | null;
  tautan_terbit: string | null;
  pembuat: string | null;
}

export async function daftarIde(konteks: Konteks): Promise<IdeKonten[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KOMINFO')) return null;
  const baris = await db.$queryRaw<
    (Omit<IdeKonten, 'tanggal_rencana'> & { tanggal_rencana: Date | null })[]
  >`
    SELECT i.id::text, i.judul, i.catatan, i.sumber_tautan, i.sumber, i.format, i.status, i.tanggal_rencana,
           i.tautan_terbit, u.nama_lengkap AS pembuat
    FROM ide_konten i LEFT JOIN app_user u ON u.id = i.dibuat_oleh
    WHERE i.periode_id = ${konteks.periodeId}::uuid
    ORDER BY i.tanggal_rencana NULLS LAST, i.created_at DESC
    LIMIT 500`;
  return baris.map((b) => ({
    ...b,
    tanggal_rencana: b.tanggal_rencana ? b.tanggal_rencana.toISOString().slice(0, 10) : null,
  }));
}

const tolak = {
  ok: false as const,
  kode: 'DILARANG' as const,
  pesan: 'Hanya pengurus Kominfo yang mengubah ide konten.',
};

export async function simpanIde(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
  id?: string,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'KOMINFO')) return tolak;
  const p = SkemaIde.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const d = p.data;
  if (id) {
    if (!z.uuid().safeParse(id).success)
      return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Ide konten tidak ditemukan.' };
    const n = await tx.$executeRaw`
      UPDATE ide_konten SET judul = ${d.judul}, catatan = ${d.catatan}, sumber_tautan = ${d.sumber_tautan},
        sumber = ${d.sumber}, format = ${d.format}, status = ${d.status}, tanggal_rencana = ${d.tanggal_rencana}::date,
        tautan_terbit = ${d.tautan_terbit}
      WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
    return n
      ? { ok: true, nilai: { id } }
      : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Ide konten tidak ditemukan.' };
  }
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO ide_konten (periode_id, judul, catatan, sumber_tautan, sumber, format, status, tanggal_rencana, tautan_terbit, dibuat_oleh)
    VALUES (${konteks.periodeId}::uuid, ${d.judul}, ${d.catatan}, ${d.sumber_tautan}, ${d.sumber}, ${d.format},
            ${d.status}, ${d.tanggal_rencana}::date, ${d.tautan_terbit}, ${konteks.sesi.userId}::uuid)
    ON CONFLICT DO NOTHING
    RETURNING id::text`;
  if (!b)
    return { ok: false, kode: 'DUPLIKAT', pesan: 'Berita ini sudah tersimpan sebagai ide konten.' };
  return { ok: true, nilai: { id: b.id } };
}

export async function hapusIde(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'KOMINFO')) return tolak;
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Ide konten tidak ditemukan.' };
  const n = await tx.$executeRaw`
    DELETE FROM ide_konten WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Ide konten tidak ditemukan.' };
}
