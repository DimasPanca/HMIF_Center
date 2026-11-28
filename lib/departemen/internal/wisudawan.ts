/**
 * Daftar wisudawan untuk proker penjemputan wisudawan (Departemen Internal, ADR-066). SERVER-ONLY.
 *
 * Situs wisuda.untirta.ac.id dijaga Cloudflare sehingga tidak bisa diambil server. Pengurus memilih
 * gelombang dan prodi 3337 Informatika di situs itu, menyalin tabelnya, lalu menempelkannya di sini.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import { cocokkanWisudawan, uraiTempelWisudawan } from '@/lib/radar/aturan';

import { anggotaDept, bacaRuang } from '../akses';
import { petaAngkatan } from '../kaderisasi/mahasiswa';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/internal/wisudawan.ts adalah modul server-only.');

export const STATUS_WISUDAWAN = ['BELUM', 'SUDAH', 'TIDAK_TERJANGKAU'] as const;
export type StatusWisudawan = (typeof STATUS_WISUDAWAN)[number];

export const SkemaTempel = z.object({
  gelombang: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{1,2}$/, 'Gelombang berformat tahun-nomor, mis. 2026-7.'),
  teks: z.string().min(3, 'Tempelkan tabel dari situs wisuda.').max(200_000),
});

export const SkemaUbahWisudawan = z.object({
  status: z.enum(STATUS_WISUDAWAN),
  kontak: z.string().trim().max(200).default(''),
  catatan: z.string().trim().max(1000).default(''),
});

export interface Wisudawan {
  id: string;
  gelombang: string;
  nama: string;
  jenis_kelamin: string | null;
  angkatan: number | null;
  kontak: string;
  status: StatusWisudawan;
  catatan: string;
  dihubungi_oleh: string | null;
  /** Cocok dengan data mahasiswa Kaderisasi (nama + angkatan). NIM tidak dibuka ke Internal. */
  terdata: boolean;
}

export async function daftarWisudawan(
  konteks: Konteks,
  periodeId: string,
): Promise<Wisudawan[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'INT')) return null;
  const [baris, mahasiswa] = await Promise.all([
    db.$queryRaw<Omit<Wisudawan, 'terdata'>[]>`
    SELECT w.id::text, w.gelombang, w.nama, w.jenis_kelamin, w.angkatan, w.kontak, w.status, w.catatan,
           u.nama_lengkap AS dihubungi_oleh
    FROM wisudawan w LEFT JOIN app_user u ON u.id = w.dihubungi_oleh
    WHERE w.periode_id = ${periodeId}::uuid
    ORDER BY w.gelombang DESC, w.nama
    LIMIT 2000`,
    petaAngkatan(),
  ]);
  const cocok = cocokkanWisudawan(
    baris.map((b) => ({ nama: b.nama, jenisKelamin: null, angkatan: b.angkatan })),
    mahasiswa,
  );
  return baris.map((b, i) => {
    const m = cocok[i]?.mahasiswa ?? null;
    return { ...b, angkatan: b.angkatan ?? m?.tahunMasuk ?? null, terdata: m !== null };
  });
}

/** Tempel tabel satu gelombang. Nama yang sudah ada di gelombang itu dilewati (tidak dobel). */
export async function tempelWisudawan(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
): Promise<Hasil<{ baru: number; dilewati: number }>> {
  if (!anggotaDept(await subjekDari(konteks), 'INT'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya anggota Departemen Internal yang mengelola daftar wisudawan.',
    };
  const p = SkemaTempel.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const baris = uraiTempelWisudawan(p.data.teks);
  if (baris.length === 0)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: 'Tidak ada nama yang terbaca. Salin tabelnya beserta kolom Nama Lengkap.',
    };
  let baru = 0;
  for (const b of baris) {
    baru += await tx.$executeRaw`
      INSERT INTO wisudawan (periode_id, gelombang, nama, jenis_kelamin, angkatan)
      VALUES (${konteks.periodeId}::uuid, ${p.data.gelombang}, ${b.nama}, ${b.jenisKelamin}, ${b.angkatan})
      ON CONFLICT (periode_id, gelombang, lower(nama)) DO NOTHING`;
  }
  return { ok: true, nilai: { baru, dilewati: baris.length - baru } };
}

export async function ubahWisudawan(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
  masukan: unknown,
): Promise<Hasil<{ status: StatusWisudawan }>> {
  if (!anggotaDept(await subjekDari(konteks), 'INT'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya anggota Departemen Internal yang mengelola daftar wisudawan.',
    };
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Data tidak ditemukan.' };
  const p = SkemaUbahWisudawan.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const n = await tx.$executeRaw`
    UPDATE wisudawan SET status = ${p.data.status}, kontak = ${p.data.kontak}, catatan = ${p.data.catatan},
      dihubungi_oleh = CASE WHEN ${p.data.status} = 'BELUM' THEN NULL ELSE ${konteks.sesi.userId}::uuid END
    WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  return n
    ? { ok: true, nilai: { status: p.data.status } }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Data tidak ditemukan.' };
}

export async function hapusGelombang(
  tx: TxKlien,
  konteks: Konteks,
  gelombang: string,
): Promise<Hasil<{ terhapus: number }>> {
  if (!anggotaDept(await subjekDari(konteks), 'INT'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya anggota Departemen Internal yang mengelola daftar wisudawan.',
    };
  if (!/^\d{4}-\d{1,2}$/.test(gelombang))
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Gelombang tidak sah.' };
  const terhapus =
    await tx.$executeRaw`DELETE FROM wisudawan WHERE periode_id = ${konteks.periodeId}::uuid AND gelombang = ${gelombang}`;
  return { ok: true, nilai: { terhapus } };
}
