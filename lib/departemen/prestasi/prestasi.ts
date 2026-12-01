/**
 * Pendataan prestasi (ADR-077). SERVER-ONLY.
 *
 * - Isian masuk dari form publik `/prestasi` (tanpa akun) beserta foto penyerahan penghargaan dan
 *   sertifikat opsional. Berkas dikompres di browser lalu dikompres ULANG di server (`kompresBerkas`)
 *   sebelum disimpan ke storage privat.
 * - Kominfo: daftar apresiasi = tugas desain (status Belum/Dikerjakan/Sudah dikerjakan).
 * - Internal: "List data mahasiswa berprestasi" — sunting, hapus, impor dan ekspor Excel.
 * - Dibaca juga Ketua dan Wakil. Data pribadi: tanpa fn_audit; aksi dicatat ke audit_log TANPA isi.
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
import {
  KOLOM_EXCEL,
  LABEL_STATUS_DESAIN,
  LABEL_TINGKAT,
  SkemaKirimPrestasi,
  SkemaPrestasi,
  STATUS_DESAIN,
  uraiTabelPrestasi,
  type StatusDesain,
  type TingkatPrestasi,
} from './murni';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/prestasi/prestasi.ts adalah modul server-only.');

export interface Prestasi {
  id: string;
  nama: string;
  nim: string;
  jurusan: string;
  tingkat: TingkatPrestasi;
  nama_prestasi: string;
  nama_kegiatan: string;
  penyelenggara: string;
  peringkat: string;
  pembimbing: string;
  url_penyelenggara: string | null;
  tema: string;
  kontak: string;
  ada_foto: boolean;
  ada_sertifikat: boolean;
  sertifikat_pdf: boolean;
  asal: 'FORM' | 'IMPOR';
  status_desain: StatusDesain;
  desain_oleh_nama: string | null;
  created_at: string;
}

const tolak = (pesan: string): Hasil<never> => ({ ok: false, kode: 'DILARANG', pesan });

async function jejak(tx: TxKlien, konteks: Konteks, aksi: string, id: string, ringkas: object) {
  await tx.$executeRaw`
    INSERT INTO audit_log (user_id, periode_id, aksi, entitas, entitas_id, nilai_lama, nilai_baru, ip_address, user_agent)
    VALUES (${konteks.sesi.userId}::uuid, ${konteks.periodeId}::uuid, ${aksi}, 'prestasi', ${id}, NULL,
            ${JSON.stringify(ringkas)}::jsonb,
            NULLIF(current_setting('app.ip', true), '')::inet, NULLIF(current_setting('app.user_agent', true), ''))`;
}

// ---------------------------------------------------------------------------
// Form publik
// ---------------------------------------------------------------------------

/**
 * Isian form publik. `foto` wajib (gambar), `sertifikat` opsional (gambar/PDF). Urutan: validasi →
 * kompres → simpan berkas → simpan baris; bila baris gagal, berkas yang terlanjur tersimpan dihapus.
 */
export async function kirimPrestasi(
  masukan: unknown,
  foto: Buffer | null,
  sertifikat: Buffer | null,
): Promise<Hasil<{ baru: boolean }>> {
  const p = SkemaKirimPrestasi.safeParse(masukan);
  if (!p.success)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.' };
  if (!foto?.length) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Unggah foto penyerahan penghargaan.' };
  const f = await kompresBerkas(foto, false);
  if (!f.ok) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: `Foto: ${f.pesan}` };
  const s = sertifikat?.length ? await kompresBerkas(sertifikat, true) : null;
  if (s && !s.ok) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: `Sertifikat: ${s.pesan}` };

  const id = randomUUID();
  const kunciFoto = keys.fotoPrestasi(id);
  const kunciSertifikat = s?.ok ? keys.sertifikatPrestasi(id, s.ekstensi) : null;
  await storage.put(kunciFoto, f.isi, f.mime);
  if (s?.ok && kunciSertifikat) await storage.put(kunciSertifikat, s.isi, s.mime);
  const bersihkan = async () => {
    await storage.delete(kunciFoto).catch(() => undefined);
    if (kunciSertifikat) await storage.delete(kunciSertifikat).catch(() => undefined);
  };

  try {
    const d = p.data;
    const hasil = await withServiceContext(async (tx) => {
      const [periode] = await tx.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
      if (!periode) return 'TANPA_PERIODE' as const;
      const [b] = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO prestasi (id, periode_id, nama, nim, jurusan, tingkat, nama_prestasi, nama_kegiatan, penyelenggara, peringkat,
                              pembimbing, url_penyelenggara, tema, kontak, foto_key, foto_ukuran,
                              sertifikat_key, sertifikat_mime, sertifikat_ukuran)
        VALUES (${id}::uuid, ${periode.id}::uuid, ${d.nama}, ${d.nim}, ${d.jurusan}, ${d.tingkat}, ${d.nama_prestasi}, ${d.nama_kegiatan},
                ${d.penyelenggara}, ${d.peringkat}, ${d.pembimbing}, ${d.url_penyelenggara}, ${d.tema}, ${d.kontak},
                ${kunciFoto}, ${f.isi.length}::int, ${kunciSertifikat}, ${s?.ok ? s.mime : null},
                ${s?.ok ? s.isi.length : null}::int)
        ON CONFLICT DO NOTHING
        RETURNING id::text`;
      return b ? ('BARU' as const) : ('GANDA' as const);
    });
    if (hasil !== 'BARU') await bersihkan();
    if (hasil === 'TANPA_PERIODE')
      return { ok: false, kode: 'BELUM_SIAP', pesan: 'Belum ada periode kepengurusan yang aktif.' };
    if (hasil === 'GANDA')
      return {
        ok: false,
        kode: 'DUPLIKAT',
        pesan: 'Prestasi ini sudah tercatat atas NIM yang sama. Hubungi pengurus bila ingin mengubahnya.',
      };
    return { ok: true, nilai: { baru: true } };
  } catch (e) {
    await bersihkan();
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Pengurus
// ---------------------------------------------------------------------------

const bolehBaca = async (k: Konteks) => {
  const s = await subjekDari(k);
  return bacaRuang(s, 'KOMINFO') || bacaRuang(s, 'INT');
};

export async function daftarPrestasi(konteks: Konteks): Promise<Prestasi[] | null> {
  if (!(await bolehBaca(konteks))) return null;
  const baris = await db.$queryRaw<(Omit<Prestasi, 'created_at'> & { created_at: Date })[]>`
    SELECT p.id::text, p.nama, p.nim, p.jurusan, p.tingkat, p.nama_prestasi, p.nama_kegiatan, p.penyelenggara, p.peringkat,
           p.pembimbing, p.url_penyelenggara, p.tema, p.kontak, (p.foto_key IS NOT NULL) AS ada_foto,
           (p.sertifikat_key IS NOT NULL) AS ada_sertifikat, (p.sertifikat_mime = 'application/pdf') AS sertifikat_pdf,
           p.asal, p.status_desain, u.nama_lengkap AS desain_oleh_nama, p.created_at
    FROM prestasi p LEFT JOIN app_user u ON u.id = p.desain_oleh
    WHERE p.periode_id = ${konteks.periodeId}::uuid
    ORDER BY p.created_at DESC
    LIMIT 2000`;
  return baris.map((b) => ({ ...b, sertifikat_pdf: !!b.sertifikat_pdf, created_at: b.created_at.toISOString() }));
}

const uuid = z.uuid();

/** Kominfo: ubah status tugas desain apresiasi. */
export async function ubahStatusDesain(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
  masukan: unknown,
): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'KOMINFO'))
    return tolak('Hanya pengurus Kominfo yang mengubah status desain apresiasi.');
  const p = z.object({ status_desain: z.enum(STATUS_DESAIN) }).safeParse(masukan);
  if (!p.success || !uuid.safeParse(id).success)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Status tidak dikenal.' };
  const st = p.data.status_desain;
  const n = await tx.$executeRaw`
    UPDATE prestasi SET status_desain = ${st},
      desain_oleh = CASE WHEN ${st} = 'BELUM' THEN NULL ELSE COALESCE(desain_oleh, ${konteks.sesi.userId}::uuid) END
    WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!n) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Data prestasi tidak ditemukan.' };
  await jejak(tx, konteks, 'prestasi.status_desain', id, { status_desain: st });
  return { ok: true, nilai: null };
}

/** Internal: sunting data prestasi (tanpa mengubah berkas dan status desain). */
export async function suntingPrestasi(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
  masukan: unknown,
): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'INT')) return tolak('Hanya pengurus Internal yang menyunting data prestasi.');
  const p = SkemaPrestasi.safeParse(masukan);
  if (!p.success)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.' };
  if (!uuid.safeParse(id).success) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Data prestasi tidak ditemukan.' };
  const d = p.data;
  try {
    const n = await tx.$executeRaw`
      UPDATE prestasi SET nama = ${d.nama}, nim = ${d.nim}, jurusan = ${d.jurusan}, tingkat = ${d.tingkat},
        nama_prestasi = ${d.nama_prestasi}, nama_kegiatan = ${d.nama_kegiatan}, penyelenggara = ${d.penyelenggara},
        peringkat = ${d.peringkat}, pembimbing = ${d.pembimbing}, url_penyelenggara = ${d.url_penyelenggara},
        tema = ${d.tema}, kontak = ${d.kontak}
      WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
    if (!n) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Data prestasi tidak ditemukan.' };
  } catch (e) {
    if (e instanceof Error && /prestasi_unik|unique/i.test(e.message))
      return { ok: false, kode: 'DUPLIKAT', pesan: 'Prestasi yang sama untuk NIM ini sudah ada.' };
    throw e;
  }
  await jejak(tx, konteks, 'prestasi.sunting', id, { sunting: true });
  return { ok: true, nilai: null };
}

/** Internal: hapus data prestasi beserta berkasnya. */
export async function hapusPrestasi(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'INT')) return tolak('Hanya pengurus Internal yang menghapus data prestasi.');
  if (!uuid.safeParse(id).success) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Data prestasi tidak ditemukan.' };
  const [b] = await tx.$queryRaw<{ foto_key: string | null; sertifikat_key: string | null }[]>`
    DELETE FROM prestasi WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid
    RETURNING foto_key, sertifikat_key`;
  if (!b) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Data prestasi tidak ditemukan.' };
  for (const k of [b.foto_key, b.sertifikat_key]) if (k) await storage.delete(k).catch(() => undefined);
  await jejak(tx, konteks, 'prestasi.hapus', id, { hapus: true });
  return { ok: true, nilai: null };
}

export interface HasilImporPrestasi {
  masuk: number;
  sudahAda: number;
  dilewati: { baris: number; alasan: string }[];
}

const MAKS_IMPOR = 5 * 1024 * 1024;

const teksSel = (v: ExcelJS.CellValue): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('text' in v && typeof v.text === 'string') return v.text;
    if ('hyperlink' in v && typeof v.hyperlink === 'string') return v.hyperlink;
    if ('richText' in v && Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return String(v.result ?? '');
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v);
};

/** Internal: impor Excel (.xlsx) dengan kolom yang sama seperti ekspor. Baris ganda dilewati. */
export async function imporPrestasi(tx: TxKlien, konteks: Konteks, isi: Buffer | null): Promise<Hasil<HasilImporPrestasi>> {
  if (!anggotaDept(await subjekDari(konteks), 'INT')) return tolak('Hanya pengurus Internal yang mengimpor data prestasi.');
  if (!isi?.length) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Pilih berkas Excel (.xlsx).' };
  if (isi.length > MAKS_IMPOR) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas Excel maksimal 5 MB.' };
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(isi as unknown as ArrayBuffer);
  } catch {
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas tidak dapat dibaca. Simpan ulang sebagai Excel (.xlsx).' };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas Excel kosong.' };
  const sel: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (r, n) => {
    const v = r.values as ExcelJS.CellValue[];
    sel[n - 1] = v.slice(1).map(teksSel);
  });
  const u = uraiTabelPrestasi(sel.map((r) => r ?? []));
  if (u.sah.length === 0)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: u.dilewati[0]?.alasan ?? 'Tidak ada baris data yang bisa diimpor.' };

  let masuk = 0;
  for (const { isian: d } of u.sah) {
    const n = await tx.$executeRaw`
      INSERT INTO prestasi (periode_id, nama, nim, jurusan, tingkat, nama_prestasi, nama_kegiatan, penyelenggara, peringkat,
                            pembimbing, url_penyelenggara, tema, kontak, asal)
      VALUES (${konteks.periodeId}::uuid, ${d.nama}, ${d.nim}, ${d.jurusan}, ${d.tingkat}, ${d.nama_prestasi}, ${d.nama_kegiatan},
              ${d.penyelenggara}, ${d.peringkat}, ${d.pembimbing}, ${d.url_penyelenggara}, ${d.tema}, ${d.kontak}, 'IMPOR')
      ON CONFLICT DO NOTHING`;
    masuk += n;
  }
  await jejak(tx, konteks, 'prestasi.impor', 'impor', { masuk, dilewati: u.dilewati.length });
  return { ok: true, nilai: { masuk, sudahAda: u.sah.length - masuk, dilewati: u.dilewati.slice(0, 50) } };
}

/** Ekspor Excel bergaya daftar lomba (kepala navy, baris berselang). */
export async function eksporPrestasiExcel(data: readonly Prestasi[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HMIF Center';
  const ws = wb.addWorksheet('Mahasiswa Berprestasi', { views: [{ state: 'frozen', ySplit: 1 }] });
  const kolom: [string, number][] = [
    ['NO', 5],
    ...KOLOM_EXCEL.map((k) => [k.judul, k.lebar] as [string, number]),
    ['STATUS DESAIN', 16],
  ];
  ws.columns = kolom.map(([, width]) => ({ width }));
  const kepala = ws.getRow(1);
  kepala.values = kolom.map(([n]) => n);
  kepala.height = 28;
  kepala.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF22408F' } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  data.forEach((p, i) => {
    const r = ws.addRow([
      i + 1,
      p.nama,
      p.nim,
      p.jurusan,
      LABEL_TINGKAT[p.tingkat],
      p.nama_prestasi,
      p.nama_kegiatan,
      p.penyelenggara,
      p.peringkat,
      p.pembimbing,
      p.url_penyelenggara ? { text: p.url_penyelenggara, hyperlink: p.url_penyelenggara } : '',
      p.tema,
      p.kontak,
      LABEL_STATUS_DESAIN[p.status_desain],
    ]);
    r.alignment = { vertical: 'top', wrapText: true };
    r.getCell(3).numFmt = '@';
    if (i % 2 === 0)
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEFF8' } };
      });
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Berkas foto/sertifikat untuk pembaca yang berhak (disajikan rute, tidak lewat URL publik). */
export async function ambilBerkasPrestasi(
  konteks: Konteks,
  id: string,
  jenis: 'foto' | 'sertifikat',
): Promise<{ isi: Buffer; mime: string; nama: string } | null> {
  if (!(await bolehBaca(konteks)) || !uuid.safeParse(id).success) return null;
  const [b] = await db.$queryRaw<
    { nim: string; foto_key: string | null; sertifikat_key: string | null; sertifikat_mime: string | null }[]
  >`SELECT nim, foto_key, sertifikat_key, sertifikat_mime FROM prestasi WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!b) return null;
  if (jenis === 'foto')
    return b.foto_key ? { isi: await storage.get(b.foto_key), mime: 'image/jpeg', nama: `foto-${b.nim}.jpg` } : null;
  if (!b.sertifikat_key || !b.sertifikat_mime) return null;
  return {
    isi: await storage.get(b.sertifikat_key),
    mime: b.sertifikat_mime,
    nama: `sertifikat-${b.nim}.${b.sertifikat_mime === 'application/pdf' ? 'pdf' : 'jpg'}`,
  };
}
