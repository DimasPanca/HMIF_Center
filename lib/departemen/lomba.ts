/**
 * Info lomba bersama (ADR-066): Internal & RnD menulis lomba AKADEMIK, Minat dan Bakat lomba
 * NON_AKADEMIK; semua pengurus membaca. SERVER-ONLY.
 *
 * Tautan wajib halaman web publik (`periksaUrl`). Pengurus boleh menjalankan "Cek sumber"
 * (lib/radar/validator.ts); hasilnya disimpan di kolom `validasi`, tidak memblokir isian manual.
 */

import ExcelJS from 'exceljs';
import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import {
  periksaTenggat,
  periksaUrl,
  validasiKlaim,
  type HasilValidasi,
} from '@/lib/radar/validator';

import { anggotaDept, type SubjekAkses } from './akses';
import { subjekDari, type Hasil } from './konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/lomba.ts adalah modul server-only.');

export const JENIS_LOMBA = ['AKADEMIK', 'NON_AKADEMIK'] as const;
export type JenisLomba = (typeof JENIS_LOMBA)[number];
export const KATEGORI_LOMBA = ['Internasional', 'Nasional', 'Regional', 'Lokal'] as const;

export function bolehTulisLomba(s: SubjekAkses, jenis: JenisLomba): boolean {
  return jenis === 'AKADEMIK'
    ? anggotaDept(s, 'INT') || anggotaDept(s, 'RND')
    : anggotaDept(s, 'MIKAT');
}

const teks = (maks: number) => z.string().trim().max(maks).default('');
const tanggalOpsional = (pesan: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, pesan)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null));

export const FORMAT_LOMBA = ['ONLINE', 'OFFLINE', 'HIBRIDA'] as const;
export type FormatLomba = (typeof FORMAT_LOMBA)[number];
/** Kolom detail (migrasi 069, ADR-085): teks bebas, kosong = tidak diketahui. */
export const KOLOM_DETAIL_TEKS = {
  pelaksanaan_teks: 200,
  biaya: 200,
  hadiah: 500,
  lokasi: 200,
  sasaran: 300,
  tema: 300,
  edisi: 50,
} as const;

export const SkemaLomba = z.object({
  jenis: z.enum(JENIS_LOMBA),
  nama: z.string().trim().min(3, 'Isi nama kegiatan.').max(300),
  kategori: z.enum(KATEGORI_LOMBA).default('Nasional'),
  bidang: teks(200),
  penyelenggara: teks(300),
  keterangan: teks(3000),
  tenggat: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal tenggat tidak sah.')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  tenggat_teks: teks(200),
  tautan: z.string().trim().min(1, 'Isi tautan pendaftaran.').max(1000),
  catatan: teks(2000),
  buka_daftar: tanggalOpsional('Tanggal buka pendaftaran tidak sah.'),
  pelaksanaan: tanggalOpsional('Tanggal pelaksanaan tidak sah.'),
  pelaksanaan_teks: teks(200),
  biaya: teks(200),
  hadiah: teks(500),
  format: z
    .enum(FORMAT_LOMBA)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  lokasi: teks(200),
  sasaran: teks(300),
  tema: teks(300),
  tautan_panduan: teks(1000),
  edisi: teks(50),
});

export interface Lomba {
  id: string;
  jenis: JenisLomba;
  nama: string;
  kategori: string;
  bidang: string;
  penyelenggara: string;
  keterangan: string;
  tenggat: string | null;
  tenggat_teks: string;
  tautan: string;
  catatan: string;
  status: 'MANUAL' | 'KANDIDAT_AI' | 'TERVERIFIKASI' | 'DITOLAK';
  validasi: HasilValidasi | null;
  buka_daftar: string | null;
  pelaksanaan: string | null;
  pelaksanaan_teks: string | null;
  biaya: string | null;
  hadiah: string | null;
  format: FormatLomba | null;
  lokasi: string | null;
  sasaran: string | null;
  tema: string | null;
  tautan_panduan: string | null;
  edisi: string | null;
  /** Waktu baris dibuat (ISO), untuk urutan "baru ditambahkan". */
  dibuat_pada: string;
}

/**
 * `bulan` = `YYYY-MM`: lomba yang tenggatnya jatuh di bulan itu (semua bila `null`). `tanpaTenggat`: ikut
 * memuat lomba yang belum punya tenggat (banyak kandidat Instagram) di urutan akhir — untuk tampilan, bukan ekspor.
 * `mendatang` = `YYYY-MM-DD`: semua lomba bertenggat mulai tanggal itu atau tanpa tenggat (tampilan bawaan).
 */
export async function daftarLomba(
  periodeId: string,
  jenis: JenisLomba,
  bulan: string | null,
  o: { tanpaTenggat?: boolean; mendatang?: string } = {},
): Promise<Lomba[]> {
  const tanpa = Boolean(o.tanpaTenggat);
  const mulai = o.mendatang && /^\d{4}-\d{2}-\d{2}$/.test(o.mendatang) ? o.mendatang : null;
  const saring = bulan && /^\d{4}-\d{2}$/.test(bulan) ? bulan : null;
  const baris = await db.$queryRaw<
    (Omit<Lomba, 'tenggat' | 'buka_daftar' | 'pelaksanaan' | 'dibuat_pada'> & {
      tenggat: Date | null;
      buka_daftar: Date | null;
      pelaksanaan: Date | null;
      created_at: Date;
    })[]
  >`
    SELECT id::text, jenis, nama, kategori, bidang, penyelenggara, keterangan, tenggat, tenggat_teks, tautan, catatan, status, validasi,
      buka_daftar, pelaksanaan, pelaksanaan_teks, biaya, hadiah, format, lokasi, sasaran, tema, tautan_panduan, edisi, created_at
    FROM lomba
    WHERE periode_id = ${periodeId}::uuid AND jenis = ${jenis} AND status <> 'DITOLAK'
      AND (${saring}::text IS NULL OR to_char(tenggat, 'YYYY-MM') = ${saring}::text OR (${tanpa} AND tenggat IS NULL))
      AND (${mulai}::date IS NULL OR tenggat IS NULL OR tenggat >= ${mulai}::date)
    ORDER BY tenggat NULLS LAST, nama
    LIMIT 1000`;
  const tgl = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  return baris.map(({ created_at, ...b }) => ({
    ...b,
    tenggat: tgl(b.tenggat),
    buka_daftar: tgl(b.buka_daftar),
    pelaksanaan: tgl(b.pelaksanaan),
    dibuat_pada: created_at.toISOString(),
  }));
}

export async function simpanLomba(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
  id: string | null,
): Promise<Hasil<{ id: string }>> {
  const p = SkemaLomba.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  if (!bolehTulisLomba(await subjekDari(konteks), p.data.jenis))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Departemen Anda tidak mengelola daftar lomba ini.',
    };
  const url = periksaUrl(p.data.tautan);
  if ('alasan' in url) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: url.alasan.pesan };
  let panduan: string | null = null;
  if (p.data.tautan_panduan) {
    const cek = periksaUrl(p.data.tautan_panduan);
    if ('alasan' in cek)
      return { ok: false, kode: 'VALIDASI_GAGAL', pesan: `Tautan panduan: ${cek.alasan.pesan}` };
    panduan = cek.url;
  }
  const d = p.data;
  const isi = (v: string) => (v ? v : null);
  try {
    if (id) {
      if (!z.uuid().safeParse(id).success)
        return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Lomba tidak ditemukan.' };
      const n = await tx.$executeRaw`
        UPDATE lomba SET nama = ${d.nama}, kategori = ${d.kategori}, bidang = ${d.bidang}, penyelenggara = ${d.penyelenggara},
          keterangan = ${d.keterangan}, tenggat = ${d.tenggat}::date, tenggat_teks = ${d.tenggat_teks}, tautan = ${url.url},
          catatan = ${d.catatan}, buka_daftar = ${d.buka_daftar}::date, pelaksanaan = ${d.pelaksanaan}::date,
          pelaksanaan_teks = ${isi(d.pelaksanaan_teks)}, biaya = ${isi(d.biaya)}, hadiah = ${isi(d.hadiah)}, format = ${d.format},
          lokasi = ${isi(d.lokasi)}, sasaran = ${isi(d.sasaran)}, tema = ${isi(d.tema)}, tautan_panduan = ${panduan}, edisi = ${isi(d.edisi)}
        WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid AND jenis = ${d.jenis}`;
      return n
        ? { ok: true, nilai: { id } }
        : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Lomba tidak ditemukan.' };
    }
    const [b] = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO lomba (periode_id, jenis, nama, kategori, bidang, penyelenggara, keterangan, tenggat, tenggat_teks, tautan, catatan, dibuat_oleh,
        buka_daftar, pelaksanaan, pelaksanaan_teks, biaya, hadiah, format, lokasi, sasaran, tema, tautan_panduan, edisi)
      VALUES (${konteks.periodeId}::uuid, ${d.jenis}, ${d.nama}, ${d.kategori}, ${d.bidang}, ${d.penyelenggara}, ${d.keterangan},
              ${d.tenggat}::date, ${d.tenggat_teks}, ${url.url}, ${d.catatan}, ${konteks.sesi.userId}::uuid,
              ${d.buka_daftar}::date, ${d.pelaksanaan}::date, ${isi(d.pelaksanaan_teks)}, ${isi(d.biaya)}, ${isi(d.hadiah)}, ${d.format},
              ${isi(d.lokasi)}, ${isi(d.sasaran)}, ${isi(d.tema)}, ${panduan}, ${isi(d.edisi)})
      RETURNING id::text`;
    return { ok: true, nilai: { id: b!.id } };
  } catch (e) {
    if (e instanceof Error && /lomba_unik|unique/i.test(e.message))
      return {
        ok: false,
        kode: 'DUPLIKAT',
        pesan: 'Lomba dengan nama dan tautan yang sama sudah ada.',
      };
    throw e;
  }
}

export async function hapusLomba(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Lomba tidak ditemukan.' };
  const [b] = await tx.$queryRaw<
    { jenis: JenisLomba; status: Lomba['status'] }[]
  >`SELECT jenis, status FROM lomba WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!b) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Lomba tidak ditemukan.' };
  if (!bolehTulisLomba(await subjekDari(konteks), b.jenis))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Departemen Anda tidak mengelola daftar lomba ini.',
    };
  // Temuan radar otomatis tidak dihapus melainkan ditandai DITOLAK, supaya putaran radar berikutnya
  // tidak memasukkannya lagi (ADR-073). Baris DITOLAK tidak tampil di daftar.
  if (b.status === 'KANDIDAT_AI')
    await tx.$executeRaw`UPDATE lomba SET status = 'DITOLAK' WHERE id = ${id}::uuid`;
  else await tx.$executeRaw`DELETE FROM lomba WHERE id = ${id}::uuid`;
  return { ok: true, nilai: null };
}

/** Siapa yang boleh menjalankan radar lomba: pengurus departemen yang mengelola salah satu jenis lomba. */
export const bolehRadarLomba = (s: SubjekAkses) =>
  bolehTulisLomba(s, 'AKADEMIK') || bolehTulisLomba(s, 'NON_AKADEMIK');

/**
 * "Cek sumber": server membuka tautan dan mencari nama penyelenggara (bila diisi, kalau tidak
 * nama lomba) di halamannya. Hasil disimpan; lomba lulus menjadi TERVERIFIKASI hanya bila
 * pengurus menekan tombolnya (bukan otomatis).
 */
export async function cekSumberLomba(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
  hariIni: string,
): Promise<Hasil<HasilValidasi>> {
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Lomba tidak ditemukan.' };
  const [b] = await tx.$queryRaw<
    {
      jenis: JenisLomba;
      nama: string;
      penyelenggara: string;
      tautan: string;
      tenggat: Date | null;
    }[]
  >`
    SELECT jenis, nama, penyelenggara, tautan, tenggat FROM lomba WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!b) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Lomba tidak ditemukan.' };
  if (!bolehTulisLomba(await subjekDari(konteks), b.jenis))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Departemen Anda tidak mengelola daftar lomba ini.',
    };
  const hasil = await validasiKlaim(
    {
      sumber: b.tautan,
      istilahWajib: [b.penyelenggara || b.nama],
      tenggat: b.tenggat ? b.tenggat.toISOString().slice(0, 10) : undefined,
    },
    hariIni,
  );
  await tx.$executeRaw`UPDATE lomba SET validasi = ${JSON.stringify({ ...hasil, dicek: new Date().toISOString() })}::jsonb WHERE id = ${id}::uuid`;
  return { ok: true, nilai: hasil };
}

export async function tandaiTerverifikasi(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
): Promise<Hasil<null>> {
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Lomba tidak ditemukan.' };
  const [b] = await tx.$queryRaw<
    { jenis: JenisLomba }[]
  >`SELECT jenis FROM lomba WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!b) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Lomba tidak ditemukan.' };
  if (!bolehTulisLomba(await subjekDari(konteks), b.jenis))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Departemen Anda tidak mengelola daftar lomba ini.',
    };
  await tx.$executeRaw`UPDATE lomba SET status = 'TERVERIFIKASI' WHERE id = ${id}::uuid`;
  return { ok: true, nilai: null };
}

/** Peringatan lunak untuk tampilan (tenggat lewat/tidak sah); tidak memblokir. */
export const peringatanTenggat = (tenggat: string | null, hariIni: string) =>
  tenggat ? (periksaTenggat(tenggat, hariIni)?.pesan ?? null) : null;

const BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
export const namaBulan = (bulan: string) =>
  `${BULAN[Number(bulan.slice(5, 7)) - 1] ?? ''} ${bulan.slice(0, 4)}`;

/**
 * Excel bergaya contoh pemilik: kepala biru navy berhuruf putih tebal, baris berselang biru muda,
 * kolom NO, NAMA KEGIATAN, KATEGORI, BIDANG, PENYELENGGARA, KETERANGAN, DEADLINE / DISEBARKAN,
 * LINK PENDAFTARAN, CATATAN.
 */
export async function eksporLombaExcel(data: readonly Lomba[], judul: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HMIF Center';
  const ws = wb.addWorksheet('Info Lomba', { views: [{ state: 'frozen', ySplit: 2 }] });
  const kolom: [string, number][] = [
    ['NO', 6],
    ['NAMA KEGIATAN', 34],
    ['KATEGORI', 13],
    ['BIDANG', 24],
    ['PENYELENGGARA', 28],
    ['KETERANGAN', 60],
    ['DEADLINE / DISEBARKAN', 22],
    ['LINK PENDAFTARAN', 34],
    ['CATATAN', 44],
  ];
  ws.columns = kolom.map(([, width]) => ({ width }));
  ws.mergeCells(1, 1, 1, kolom.length);
  const j = ws.getCell(1, 1);
  j.value = judul;
  j.font = { bold: true, size: 13, color: { argb: 'FF111C44' } };
  ws.getRow(1).height = 22;

  const kepala = ws.getRow(2);
  kepala.values = kolom.map(([n]) => n);
  kepala.height = 30;
  kepala.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF22408F' } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  data.forEach((l, i) => {
    const r = ws.addRow([
      i + 1,
      l.nama,
      l.kategori,
      l.bidang,
      l.penyelenggara,
      l.keterangan,
      l.tenggat_teks || (l.tenggat ?? ''),
      { text: l.tautan, hyperlink: l.tautan },
      l.catatan,
    ]);
    r.alignment = { vertical: 'top', wrapText: true };
    r.getCell(1).alignment = { vertical: 'top', horizontal: 'center' };
    r.getCell(3).alignment = { vertical: 'top', horizontal: 'center' };
    r.getCell(8).font = { color: { argb: 'FF0066A9' }, underline: true };
    if (i % 2 === 0) {
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEFF8' } };
      });
    }
  });
  ws.eachRow((r, n) => {
    if (n < 2) return;
    r.eachCell({ includeEmpty: true }, (c) => {
      c.border = {
        top: { style: 'thin', color: { argb: 'FFB8C4D6' } },
        bottom: { style: 'thin', color: { argb: 'FFB8C4D6' } },
        left: { style: 'thin', color: { argb: 'FFB8C4D6' } },
        right: { style: 'thin', color: { argb: 'FFB8C4D6' } },
      };
    });
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
