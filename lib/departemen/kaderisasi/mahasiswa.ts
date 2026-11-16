/**
 * Data mahasiswa Informatika untuk Departemen Kaderisasi (ADR-068). SERVER-ONLY.
 *
 * - Data induk lintas periode (NIM, nama, tahun masuk, status). Data pribadi: dibaca Kaderisasi,
 *   Ketua, Wakil saja; tidak pernah dikirim ke AI.
 * - Impor dari Excel (kolom Nama, NIM, Tahun Masuk; urutan bebas, baris judul dicari otomatis).
 *   NIM yang sudah ada diperbarui, bukan digandakan.
 * - Tabel tanpa trigger audit per baris (ratusan baris data pribadi). Setiap mutasi dicatat di sini
 *   ke audit_log sebagai ringkasan TANPA nama/NIM.
 */

import ExcelJS from 'exceljs';
import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kaderisasi/mahasiswa.ts adalah modul server-only.');

export const STATUS_MAHASISWA = ['AKTIF', 'LULUS', 'CUTI', 'KELUAR'] as const;
export type StatusMahasiswa = (typeof STATUS_MAHASISWA)[number];
export const MAKS_IMPOR = 5 * 1024 * 1024;

const tahunIni = () => new Date().getFullYear();

export const SkemaMahasiswa = z.object({
  nim: z
    .string()
    .trim()
    .regex(/^\d{8,12}$/, 'NIM berupa 8–12 digit angka.'),
  nama: z.string().trim().min(2, 'Isi nama mahasiswa.').max(200),
  tahun_masuk: z.coerce
    .number()
    .int('Tahun masuk tidak valid.')
    .min(1990, 'Tahun masuk tidak valid.')
    .refine((t) => t <= tahunIni() + 1, 'Tahun masuk tidak valid.'),
  status: z.enum(STATUS_MAHASISWA).default('AKTIF'),
  catatan: z.string().trim().max(500).default(''),
});
export type MasukanMahasiswa = z.infer<typeof SkemaMahasiswa>;

export interface Mahasiswa {
  nim: string;
  nama: string;
  tahun_masuk: number;
  status: StatusMahasiswa;
  catatan: string;
}

export interface RingkasMahasiswa {
  total: number;
  perAngkatan: { tahun: number; aktif: number; lainnya: number }[];
}

export async function daftarMahasiswa(
  konteks: Konteks,
): Promise<{ data: Mahasiswa[]; ringkas: RingkasMahasiswa } | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  const data = await db.$queryRaw<Mahasiswa[]>`
    SELECT nim, nama, tahun_masuk, status, catatan FROM mahasiswa ORDER BY tahun_masuk DESC, nim
    LIMIT 5000`;
  const peta = new Map<number, { aktif: number; lainnya: number }>();
  for (const m of data) {
    const e = peta.get(m.tahun_masuk) ?? { aktif: 0, lainnya: 0 };
    if (m.status === 'AKTIF') e.aktif += 1;
    else e.lainnya += 1;
    peta.set(m.tahun_masuk, e);
  }
  return {
    data,
    ringkas: {
      total: data.length,
      perAngkatan: [...peta]
        .map(([tahun, v]) => ({ tahun, ...v }))
        .sort((a, b) => a.tahun - b.tahun),
    },
  };
}

async function jejak(
  tx: TxKlien,
  konteks: Konteks,
  aksi: string,
  ringkas: Record<string, unknown>,
) {
  await tx.$executeRaw`
    INSERT INTO audit_log (user_id, periode_id, aksi, entitas, entitas_id, nilai_lama, nilai_baru, ip_address, user_agent)
    VALUES (${konteks.sesi.userId}::uuid, ${konteks.periodeId}::uuid, ${aksi}, 'mahasiswa', NULL, NULL,
            ${JSON.stringify(ringkas)}::jsonb,
            NULLIF(current_setting('app.ip', true), '')::inet, NULLIF(current_setting('app.user_agent', true), ''))`;
}

const tolak = (pesan: string) => ({ ok: false as const, kode: 'DILARANG' as const, pesan });

export async function simpanMahasiswa(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
): Promise<Hasil<{ nim: string; baru: boolean }>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD'))
    return tolak('Hanya pengurus Departemen Kaderisasi yang mengubah data mahasiswa.');
  const p = SkemaMahasiswa.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const d = p.data;
  const [b] = await tx.$queryRaw<{ baru: boolean }[]>`
    INSERT INTO mahasiswa (nim, nama, tahun_masuk, status, catatan)
    VALUES (${d.nim}, ${d.nama}, ${d.tahun_masuk}::int, ${d.status}, ${d.catatan})
    ON CONFLICT (nim) DO UPDATE SET nama = EXCLUDED.nama, tahun_masuk = EXCLUDED.tahun_masuk,
      status = EXCLUDED.status, catatan = EXCLUDED.catatan
    RETURNING (xmax = 0) AS baru`;
  await jejak(tx, konteks, b?.baru ? 'CREATE' : 'UPDATE', { jumlah: 1 });
  return { ok: true, nilai: { nim: d.nim, baru: Boolean(b?.baru) } };
}

export async function hapusMahasiswa(
  tx: TxKlien,
  konteks: Konteks,
  nim: string,
): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD'))
    return tolak('Hanya pengurus Departemen Kaderisasi yang mengubah data mahasiswa.');
  if (!/^\d{8,12}$/.test(nim))
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Mahasiswa tidak ditemukan.' };
  const n = await tx.$executeRaw`DELETE FROM mahasiswa WHERE nim = ${nim}`;
  if (!n) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Mahasiswa tidak ditemukan.' };
  await jejak(tx, konteks, 'DELETE', { jumlah: 1 });
  return { ok: true, nilai: null };
}

// ---------------------------------------------------------------------------
// Impor Excel
// ---------------------------------------------------------------------------

export interface HasilUrai {
  baris: MasukanMahasiswa[];
  dilewati: { baris: number; alasan: string }[];
}

const normal = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

/** Isi sel sebagai teks. NIM yang tersimpan sebagai angka dikembalikan tanpa desimal. */
function teksSel(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.trunc(v));
  if (v instanceof Date) return String(v.getFullYear());
  if (typeof v === 'object') {
    if ('result' in v && v.result !== undefined) return teksSel(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return String(v.text);
  }
  return String(v);
}

/**
 * Baca lembar pertama: cari baris judul yang memuat "NIM" dan "Nama" (dan "Tahun Masuk" /
 * "Angkatan"). Bila tahun masuk tidak ada, ditebak dari digit ke-5–6 NIM Untirta (3337**21**…).
 * Murni terhadap workbook; diuji unit dengan berkas sintetis.
 */
export function uraiLembar(ws: ExcelJS.Worksheet): HasilUrai {
  let judul = -1;
  let kol = { nim: -1, nama: -1, tahun: -1, status: -1 };
  for (let r = 1; r <= Math.min(ws.rowCount, 20) && judul < 0; r++) {
    const sel = (ws.getRow(r).values as ExcelJS.CellValue[]).map((v) => normal(teksSel(v)));
    const cari = (...k: string[]) => sel.findIndex((s) => k.includes(s));
    const nim = cari('nim', 'npm', 'nomorindukmahasiswa');
    const nama = cari('nama', 'namalengkap', 'namamahasiswa');
    if (nim > 0 && nama > 0) {
      judul = r;
      kol = {
        nim,
        nama,
        tahun: cari('tahunmasuk', 'angkatan', 'tahunangkatan'),
        status: cari('status'),
      };
    }
  }
  if (judul < 0)
    return {
      baris: [],
      dilewati: [{ baris: 0, alasan: 'Kolom "NIM" dan "Nama" tidak ditemukan.' }],
    };

  const baris: MasukanMahasiswa[] = [];
  const dilewati: HasilUrai['dilewati'] = [];
  const terlihat = new Set<string>();
  for (let r = judul + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const ambil = (i: number) => (i > 0 ? teksSel(row.getCell(i).value).trim() : '');
    const nim = ambil(kol.nim).replace(/\s+/g, '');
    const nama = ambil(kol.nama).replace(/\s+/g, ' ');
    if (!nim && !nama) continue;
    let tahun = Number(ambil(kol.tahun));
    if (!tahun && /^\d{10}$/.test(nim)) tahun = 2000 + Number(nim.slice(4, 6));
    const statusMentah = ambil(kol.status).toUpperCase();
    const status = (STATUS_MAHASISWA as readonly string[]).includes(statusMentah)
      ? (statusMentah as StatusMahasiswa)
      : 'AKTIF';
    const p = SkemaMahasiswa.safeParse({ nim, nama, tahun_masuk: tahun, status });
    if (!p.success) {
      dilewati.push({ baris: r, alasan: p.error.issues[0]?.message ?? 'Baris tidak valid.' });
      continue;
    }
    if (terlihat.has(p.data.nim)) {
      dilewati.push({ baris: r, alasan: `NIM ganda di berkas (${p.data.nim}).` });
      continue;
    }
    terlihat.add(p.data.nim);
    baris.push(p.data);
  }
  return { baris, dilewati };
}

export async function uraiExcel(isi: Buffer): Promise<HasilUrai | null> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(isi as unknown as ArrayBuffer);
  } catch {
    return null;
  }
  const ws = wb.worksheets[0];
  return ws ? uraiLembar(ws) : null;
}

export interface HasilImpor {
  baru: number;
  diperbarui: number;
  dilewati: { baris: number; alasan: string }[];
}

export async function imporMahasiswa(
  tx: TxKlien,
  konteks: Konteks,
  isi: Buffer | null,
): Promise<Hasil<HasilImpor>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD'))
    return tolak('Hanya pengurus Departemen Kaderisasi yang mengimpor data mahasiswa.');
  if (!isi?.length)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Pilih berkas Excel (.xlsx).' };
  if (isi.length > MAKS_IMPOR)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas Excel maksimal 5 MB.' };
  const u = await uraiExcel(isi);
  if (!u)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: 'Berkas tidak dapat dibaca. Simpan ulang sebagai Excel Workbook (.xlsx).',
    };
  if (!u.baris.length)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: u.dilewati[0]?.alasan ?? 'Tidak ada baris data yang bisa diimpor.',
    };

  let baru = 0;
  // Satu pernyataan per 200 baris: cepat di pooler jauh, tetap dalam satu transaksi.
  for (let i = 0; i < u.baris.length; i += 200) {
    const potong = u.baris.slice(i, i + 200);
    const hasil = await tx.$queryRaw<{ baru: boolean }[]>`
      INSERT INTO mahasiswa (nim, nama, tahun_masuk, status)
      SELECT * FROM UNNEST(${potong.map((b) => b.nim)}::text[], ${potong.map((b) => b.nama)}::text[],
                           ${potong.map((b) => b.tahun_masuk)}::int[], ${potong.map((b) => b.status)}::text[])
      ON CONFLICT (nim) DO UPDATE SET nama = EXCLUDED.nama, tahun_masuk = EXCLUDED.tahun_masuk
      RETURNING (xmax = 0) AS baru`;
    baru += hasil.filter((h) => h.baru).length;
  }
  const diperbarui = u.baris.length - baru;
  await jejak(tx, konteks, 'IMPORT', { baru, diperbarui, dilewati: u.dilewati.length });
  return { ok: true, nilai: { baru, diperbarui, dilewati: u.dilewati.slice(0, 50) } };
}

/** Kunci pencocokan wisudawan untuk Departemen Internal: hanya nama + tahun masuk, tanpa NIM. */
export async function petaAngkatan(): Promise<{ nama: string; nim: string; tahunMasuk: number }[]> {
  return db.$queryRaw<{ nama: string; nim: string; tahunMasuk: number }[]>`
    SELECT nama, nim, tahun_masuk AS "tahunMasuk" FROM mahasiswa`;
}
