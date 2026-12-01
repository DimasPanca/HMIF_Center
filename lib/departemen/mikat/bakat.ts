/**
 * Pendataan bakat Departemen Minat dan Bakat (ADR-069). SERVER-ONLY.
 *
 * - Isian masuk dari form publik `/bakat` (tanpa akun, disebar per angkatan lewat `?angkatan=`).
 * - Dibaca pengurus Minat dan Bakat, Ketua, Wakil. Data pribadi: tidak dikirim ke AI mana pun.
 * - Tabel tanpa trigger audit; tindak lanjut dan penghapusan dicatat di sini ke audit_log TANPA isi.
 */

import { randomUUID } from 'node:crypto';

import ExcelJS from 'exceljs';
import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { kompresBerkas } from '@/lib/berkas/kompres';
import { db } from '@/lib/db/client';
import { withServiceContext, type TxKlien } from '@/lib/db/with-audit-context';
import { storage } from '@/lib/storage';
import { keys } from '@/lib/storage/keys';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';
import { BIDANG_BAKAT, LABEL_BIDANG, type BidangBakat } from './bidang';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/mikat/bakat.ts adalah modul server-only.');

export { BIDANG_BAKAT, LABEL_BIDANG, type BidangBakat } from './bidang';

const nim = z
  .string()
  .trim()
  .regex(/^\d{8,12}$/, 'NIM berupa 8–12 digit angka.');

export const SkemaKirimBakat = z
  .object({
    nama: z.string().trim().min(2, 'Isi nama lengkap.').max(200),
    nim,
    angkatan: z.coerce
      .number({ error: 'Pilih angkatan.' })
      .int()
      .min(2000, 'Pilih angkatan.')
      .refine((t) => t <= new Date().getFullYear() + 1, 'Pilih angkatan.'),
    bidang: z.enum(BIDANG_BAKAT, { error: 'Pilih bidang bakat.' }),
    cabang: z.string().trim().min(2, 'Tulis cabangnya, mis. Futsal atau Mobile Legends.').max(100),
    bentuk: z.enum(['INDIVIDU', 'TIM']).default('INDIVIDU'),
    nama_tim: z.string().trim().max(100).default(''),
    anggota: z
      .array(z.object({ nama: z.string().trim().min(2, 'Isi nama anggota tim.').max(200), nim }))
      .max(15, 'Anggota tim maksimal 15 orang.')
      .default([]),
    prestasi: z.string().trim().max(2000).default(''),
    portofolio: z
      .string()
      .trim()
      .max(500)
      .optional()
      .or(z.literal(''))
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || /^https?:\/\//i.test(v), 'Tautan portofolio diawali https://.'),
    kontak: z.string().trim().max(100).default(''),
  })
  .superRefine((d, ctx) => {
    if (d.bentuk === 'TIM' && d.anggota.length === 0)
      ctx.addIssue({
        code: 'custom',
        path: ['anggota'],
        message: 'Tambahkan minimal satu anggota tim.',
      });
  })
  .transform((d) => (d.bentuk === 'INDIVIDU' ? { ...d, nama_tim: '', anggota: [] } : d));

export async function keadaanFormBakat(): Promise<{ buka: boolean; alasan?: string }> {
  const aktif = await db.periode.findFirst({ where: { status: 'AKTIF' }, select: { id: true } });
  return aktif
    ? { buka: true }
    : { buka: false, alasan: 'Belum ada periode kepengurusan yang aktif.' };
}

export interface SertifikatTersimpan {
  id: string;
  key: string;
  mime: 'image/jpeg' | 'application/pdf';
  ukuran: number;
}

export async function kirimBakat(
  tx: TxKlien,
  masukan: unknown,
  sertifikat: SertifikatTersimpan | null = null,
): Promise<Hasil<{ baru: boolean }>> {
  const p = SkemaKirimBakat.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const [periode] = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  if (!periode)
    return { ok: false, kode: 'BELUM_SIAP', pesan: 'Belum ada periode kepengurusan yang aktif.' };
  const d = p.data;
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO bakat (id, periode_id, nama, nim, angkatan, bidang, cabang, bentuk, nama_tim, anggota, prestasi, portofolio, kontak,
                       sertifikat_key, sertifikat_mime, sertifikat_ukuran)
    VALUES (${sertifikat?.id ?? randomUUID()}::uuid, ${periode.id}::uuid, ${d.nama}, ${d.nim}, ${d.angkatan}::int, ${d.bidang},
            ${d.cabang}, ${d.bentuk}, ${d.nama_tim}, ${JSON.stringify(d.anggota)}::jsonb, ${d.prestasi}, ${d.portofolio}, ${d.kontak},
            ${sertifikat?.key ?? null}, ${sertifikat?.mime ?? null}, ${sertifikat?.ukuran ?? null}::int)
    ON CONFLICT DO NOTHING
    RETURNING id::text`;
  if (!b)
    return {
      ok: false,
      kode: 'DUPLIKAT',
      pesan:
        'Bakat dengan NIM, bidang, dan cabang ini sudah tercatat. Hubungi pengurus Minat dan Bakat bila ingin mengubahnya.',
    };
  return { ok: true, nilai: { baru: true } };
}

/**
 * Form publik dengan sertifikat opsional (ADR-077): isian divalidasi dulu, sertifikat dikompres ulang
 * di server dan disimpan ke storage privat, baru baris ditulis. Bila baris gagal (mis. ganda), berkas
 * yang terlanjur tersimpan dihapus.
 */
export async function kirimBakatPublik(masukan: unknown, sertifikat: Buffer | null): Promise<Hasil<{ baru: boolean }>> {
  const awal = SkemaKirimBakat.safeParse(masukan);
  if (!awal.success)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: awal.error.issues[0]?.message ?? 'Isian tidak valid.' };
  let simpanan: SertifikatTersimpan | null = null;
  if (sertifikat?.length) {
    const k = await kompresBerkas(sertifikat, true);
    if (!k.ok) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: `Sertifikat: ${k.pesan}` };
    const id = randomUUID();
    simpanan = { id, key: keys.sertifikatBakat(id, k.ekstensi), mime: k.mime, ukuran: k.isi.length };
    await storage.put(simpanan.key, k.isi, k.mime);
  }
  try {
    const h = await withServiceContext((tx) => kirimBakat(tx, masukan, simpanan));
    if (!h.ok && simpanan) await storage.delete(simpanan.key).catch(() => undefined);
    return h;
  } catch (e) {
    if (simpanan) await storage.delete(simpanan.key).catch(() => undefined);
    throw e;
  }
}

/** Sertifikat bakat untuk pembaca Ruang Minat dan Bakat. */
export async function ambilSertifikatBakat(
  konteks: Konteks,
  id: string,
): Promise<{ isi: Buffer; mime: string; nama: string } | null> {
  if (!bacaRuang(await subjekDari(konteks), 'MIKAT') || !z.uuid().safeParse(id).success) return null;
  const [b] = await db.$queryRaw<{ nim: string; sertifikat_key: string | null; sertifikat_mime: string | null }[]>`
    SELECT nim, sertifikat_key, sertifikat_mime FROM bakat WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!b?.sertifikat_key || !b.sertifikat_mime) return null;
  return {
    isi: await storage.get(b.sertifikat_key),
    mime: b.sertifikat_mime,
    nama: `sertifikat-${b.nim}.${b.sertifikat_mime === 'application/pdf' ? 'pdf' : 'jpg'}`,
  };
}

export interface Bakat {
  id: string;
  nama: string;
  nim: string;
  angkatan: number;
  bidang: BidangBakat;
  cabang: string;
  bentuk: 'INDIVIDU' | 'TIM';
  nama_tim: string;
  anggota: { nama: string; nim: string }[];
  prestasi: string;
  portofolio: string | null;
  kontak: string;
  status: 'BELUM' | 'SUDAH';
  catatan: string;
  dihubungi_oleh: string | null;
  /** Ada sertifikat terunggah (ADR-077); `sertifikat_pdf` untuk ikon. */
  ada_sertifikat: boolean;
  sertifikat_pdf: boolean;
  created_at: string;
}

export async function daftarBakat(konteks: Konteks): Promise<Bakat[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'MIKAT')) return null;
  const baris = await db.$queryRaw<(Omit<Bakat, 'created_at'> & { created_at: Date })[]>`
    SELECT b.id::text, b.nama, b.nim, b.angkatan, b.bidang, b.cabang, b.bentuk, b.nama_tim, b.anggota,
           b.prestasi, b.portofolio, b.kontak, b.status, b.catatan, u.nama_lengkap AS dihubungi_oleh,
           (b.sertifikat_key IS NOT NULL) AS ada_sertifikat, COALESCE(b.sertifikat_mime = 'application/pdf', false) AS sertifikat_pdf,
           b.created_at
    FROM bakat b LEFT JOIN app_user u ON u.id = b.dihubungi_oleh
    WHERE b.periode_id = ${konteks.periodeId}::uuid
    ORDER BY b.status, b.created_at DESC
    LIMIT 2000`;
  return baris.map((b) => ({ ...b, created_at: b.created_at.toISOString() }));
}

async function jejak(tx: TxKlien, konteks: Konteks, aksi: string, id: string, ringkas: object) {
  await tx.$executeRaw`
    INSERT INTO audit_log (user_id, periode_id, aksi, entitas, entitas_id, nilai_lama, nilai_baru, ip_address, user_agent)
    VALUES (${konteks.sesi.userId}::uuid, ${konteks.periodeId}::uuid, ${aksi}, 'bakat', ${id}, NULL,
            ${JSON.stringify(ringkas)}::jsonb,
            NULLIF(current_setting('app.ip', true), '')::inet, NULLIF(current_setting('app.user_agent', true), ''))`;
}

export const SkemaTindakLanjut = z.object({
  status: z.enum(['BELUM', 'SUDAH']),
  catatan: z.string().trim().max(1000).default(''),
});

export async function ubahTindakLanjut(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
  masukan: unknown,
): Promise<Hasil<{ status: 'BELUM' | 'SUDAH' }>> {
  if (!anggotaDept(await subjekDari(konteks), 'MIKAT'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya pengurus Minat dan Bakat yang menindaklanjuti isian bakat.',
    };
  const p = SkemaTindakLanjut.safeParse(masukan);
  if (!p.success || !z.uuid().safeParse(id).success)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Isian tindak lanjut tidak valid.' };
  const n = await tx.$executeRaw`
    UPDATE bakat SET status = ${p.data.status}, catatan = ${p.data.catatan},
      dihubungi_oleh = CASE WHEN ${p.data.status} = 'SUDAH' THEN COALESCE(dihubungi_oleh, ${konteks.sesi.userId}::uuid) ELSE NULL END
    WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!n) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Isian bakat tidak ditemukan.' };
  await jejak(tx, konteks, 'UPDATE', id, { status: p.data.status });
  return { ok: true, nilai: { status: p.data.status } };
}

export async function hapusBakat(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'MIKAT') || !z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Isian bakat tidak ditemukan.' };
  const [b] = await tx.$queryRaw<{ sertifikat_key: string | null }[]>`
    DELETE FROM bakat WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid RETURNING sertifikat_key`;
  if (!b) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Isian bakat tidak ditemukan.' };
  if (b.sertifikat_key) await storage.delete(b.sertifikat_key).catch(() => undefined);
  await jejak(tx, konteks, 'DELETE', id, { jumlah: 1 });
  return { ok: true, nilai: null };
}

/** Ekspor Excel bergaya sama dengan ekspor lomba (kepala navy, baris selang-seling). */
export async function eksporBakatExcel(data: readonly Bakat[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data Bakat');
  const kolom: [string, number][] = [
    ['NO', 5],
    ['NAMA', 26],
    ['NIM', 14],
    ['ANGKATAN', 10],
    ['BIDANG', 22],
    ['CABANG', 18],
    ['BENTUK', 10],
    ['TIM & ANGGOTA', 34],
    ['PRESTASI', 40],
    ['PORTOFOLIO', 30],
    ['KONTAK', 18],
    ['TINDAK LANJUT', 14],
    ['CATATAN', 30],
  ];
  ws.columns = kolom.map(([header, width]) => ({ header, width }));
  const kepala = ws.getRow(1);
  kepala.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  kepala.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF22408F' } };
  kepala.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  data.forEach((b, i) => {
    const r = ws.addRow([
      i + 1,
      b.nama,
      b.nim,
      b.angkatan,
      LABEL_BIDANG[b.bidang],
      b.cabang,
      b.bentuk === 'TIM' ? 'Tim' : 'Individu',
      b.bentuk === 'TIM'
        ? [b.nama_tim, ...b.anggota.map((a) => `${a.nama} (${a.nim})`)].filter(Boolean).join('\n')
        : '',
      b.prestasi,
      b.portofolio ?? '',
      b.kontak,
      b.status === 'SUDAH' ? `Sudah${b.dihubungi_oleh ? ` (${b.dihubungi_oleh})` : ''}` : 'Belum',
      b.catatan,
    ]);
    r.alignment = { vertical: 'top', wrapText: true };
    if (i % 2 === 1) r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEFF8' } };
  });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
