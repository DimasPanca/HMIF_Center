/**
 * Aset desain Kominfo (ADR-070). SERVER-ONLY.
 *
 * - Kominfo mengunggah logo, templat, font, foto (≤ 25 MB) atau menyimpan palet warna tanpa berkas.
 * - Semua pengurus aktif membaca dan mengunduh (halaman /aset).
 * - Jenis berkas dicek dari isi. SVG diterima hanya bila berupa SVG dan tidak memuat skrip; tetap
 *   disajikan dengan CSP sandbox supaya tidak bisa menjalankan apa pun bila dibuka langsung.
 */

import { randomUUID } from 'node:crypto';

import { fileTypeFromBuffer } from 'file-type';
import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import { storage } from '@/lib/storage';
import { keys, type EkstensiAset } from '@/lib/storage/keys';

import { anggotaDept } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kominfo/aset.ts adalah modul server-only.');

export const MAKS_ASET = 25 * 1024 * 1024;
export const KATEGORI_ASET = ['LOGO', 'PALET', 'TEMPLAT', 'FONT', 'FOTO', 'LAINNYA'] as const;
export type KategoriAset = (typeof KATEGORI_ASET)[number];

const MIME: Record<EkstensiAset, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  zip: 'application/zip',
  ttf: 'font/ttf',
  otf: 'font/otf',
};
export const BISA_PRATINJAU = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);

const SkemaWarna = z.object({
  nama: z.string().trim().max(60).default(''),
  hex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Kode warna berformat #RRGGBB.')
    .transform((h) => h.toUpperCase()),
});

export const SkemaAset = z.object({
  nama: z.string().trim().min(2, 'Isi nama aset.').max(200),
  kategori: z.enum(KATEGORI_ASET, { error: 'Pilih kategori aset.' }),
  deskripsi: z.string().trim().max(1000).default(''),
  warna: z.array(SkemaWarna).max(24, 'Palet maksimal 24 warna.').default([]),
});

/** Uraikan teks palet: satu warna per baris, "Nama #RRGGBB" atau "#RRGGBB". Murni, diuji unit. */
export function uraiPalet(teks: string): { nama: string; hex: string }[] {
  return teks
    .split(/[\r\n;,]+/)
    .map((b) => b.trim())
    .flatMap((b) => {
      const m = b.match(/#?([0-9a-fA-F]{6})\b/);
      if (!m) return [];
      const nama = b
        .replace(m[0], '')
        .replace(/[:\-–=]+\s*$/, '')
        .trim();
      return [{ nama: nama.slice(0, 60), hex: `#${m[1]!.toUpperCase()}` }];
    })
    .slice(0, 24);
}

/** Jenis berkas dari isinya. Murni terhadap buffer; diuji unit. */
export async function jenisAset(isi: Buffer): Promise<EkstensiAset | null> {
  const t = await fileTypeFromBuffer(isi);
  if (t) {
    const peta: Record<string, EkstensiAset> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
      'application/zip': 'zip',
      'font/ttf': 'ttf',
      'font/otf': 'otf',
    };
    if (peta[t.mime]) return peta[t.mime]!;
    // XML (mis. SVG berprolog <?xml ?>) lanjut ke pemeriksaan SVG di bawah.
    if (t.mime !== 'application/xml' && t.ext !== 'xml' && t.ext !== 'svg') return null;
  }
  const teks = isi.subarray(0, Math.min(isi.length, 512 * 1024)).toString('utf8');
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(teks)) {
    if (/<script|\son\w+\s*=|javascript:|<foreignObject/i.test(teks)) return null;
    return 'svg';
  }
  return null;
}

export interface Aset {
  id: string;
  nama: string;
  kategori: KategoriAset;
  deskripsi: string;
  warna: { nama: string; hex: string }[];
  nama_berkas: string | null;
  mime: string | null;
  ukuran: number | null;
  pengunggah: string | null;
  updated_at: string;
}

export async function daftarAset(konteks: Konteks): Promise<Aset[]> {
  if (!konteks.roles.length) return [];
  const baris = await db.$queryRaw<(Omit<Aset, 'updated_at'> & { updated_at: Date })[]>`
    SELECT a.id::text, a.nama, a.kategori, a.deskripsi, a.warna, a.nama_berkas, a.mime, a.ukuran,
           u.nama_lengkap AS pengunggah, a.updated_at
    FROM aset a LEFT JOIN app_user u ON u.id = a.dibuat_oleh
    ORDER BY array_position(ARRAY['LOGO','PALET','TEMPLAT','FONT','FOTO','LAINNYA'], a.kategori), a.nama`;
  return baris.map((b) => ({ ...b, updated_at: b.updated_at.toISOString() }));
}

const tolak = {
  ok: false as const,
  kode: 'DILARANG' as const,
  pesan: 'Hanya pengurus Kominfo yang mengelola aset.',
};

export async function simpanAset(
  jalankan: <T>(fn: (tx: TxKlien) => Promise<T>) => Promise<T>,
  konteks: Konteks,
  masukan: unknown,
  berkas: { isi: Buffer; nama: string } | null,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'KOMINFO')) return tolak;
  const p = SkemaAset.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const d = p.data;
  if (!berkas && d.warna.length === 0)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: d.kategori === 'PALET' ? 'Tambahkan minimal satu warna.' : 'Pilih berkas aset.',
    };

  const id = randomUUID();
  let simpanan: { key: string; mime: string; ukuran: number; nama: string } | null = null;
  if (berkas) {
    if (berkas.isi.length > MAKS_ASET)
      return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Berkas maksimal 25 MB.' };
    const ext = await jenisAset(berkas.isi);
    if (!ext)
      return {
        ok: false,
        kode: 'VALIDASI_GAGAL',
        pesan: 'Berkas harus PNG, JPG, WEBP, SVG (tanpa skrip), PDF, ZIP, TTF, atau OTF.',
      };
    simpanan = {
      key: keys.asetDesain(id, ext),
      mime: MIME[ext],
      ukuran: berkas.isi.length,
      nama: berkas.nama.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 255) || `aset.${ext}`,
    };
    await storage.put(simpanan.key, berkas.isi, simpanan.mime);
  }
  try {
    await jalankan(
      (tx) =>
        tx.$executeRaw`
        INSERT INTO aset (id, nama, kategori, deskripsi, warna, storage_key, mime, ukuran, nama_berkas, dibuat_oleh)
        VALUES (${id}::uuid, ${d.nama}, ${d.kategori}, ${d.deskripsi}, ${JSON.stringify(d.warna)}::jsonb,
                ${simpanan?.key ?? null}, ${simpanan?.mime ?? null}, ${simpanan?.ukuran ?? null}::int,
                ${simpanan?.nama ?? null}, ${konteks.sesi.userId}::uuid)`,
    );
  } catch (e) {
    if (simpanan) await storage.delete(simpanan.key).catch(() => undefined);
    throw e;
  }
  return { ok: true, nilai: { id } };
}

export async function ambilBerkasAset(
  konteks: Konteks,
  id: string,
): Promise<{ isi: Buffer; mime: string; nama: string } | null> {
  if (!konteks.roles.length || !z.uuid().safeParse(id).success) return null;
  const [a] = await db.$queryRaw<
    { storage_key: string | null; mime: string | null; nama_berkas: string | null }[]
  >`SELECT storage_key, mime, nama_berkas FROM aset WHERE id = ${id}::uuid`;
  if (!a?.storage_key || !a.mime) return null;
  return { isi: await storage.get(a.storage_key), mime: a.mime, nama: a.nama_berkas ?? 'aset' };
}

export async function hapusAset(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'KOMINFO')) return tolak;
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Aset tidak ditemukan.' };
  const [a] = await tx.$queryRaw<{ storage_key: string | null }[]>`
    DELETE FROM aset WHERE id = ${id}::uuid RETURNING storage_key`;
  if (!a) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Aset tidak ditemukan.' };
  if (a.storage_key) await storage.delete(a.storage_key).catch(() => undefined);
  return { ok: true, nilai: null };
}
