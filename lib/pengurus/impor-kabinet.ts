/**
 * Pemetaan berkas "Data Pengurus Kabinet" (hasil Google Form + sheet per departemen) ke data aplikasi
 * (ADR-079). Murni — tanpa database dan tanpa berkas — supaya aturannya bisa diuji; dipakai
 * `scripts/impor-pengurus.ts`.
 *
 * Sumber kebenaran = sheet per bagian (`Topman`, `Internal`, `Eksternal`, `Rnd`, `Mikat`, `Kaderisasi`,
 * `Kominfo`): lebih lengkap daripada sheet jawaban form. Kolom yang dipakai hanya yang perlu untuk akun
 * dan Data Pengurus: nama, NIM, jabatan, nomor WhatsApp, nomor darurat, nama-hubungan kontak darurat.
 * Alamat, tanggal lahir, Instagram, dan foto sengaja TIDAK dibaca.
 */

import type { RoleCode } from '@/lib/auth/permissions';
import { normalkanNomor, pisahNomor } from '@/lib/pengurus/skema-kontak';

/** Nama sheet (huruf kecil) → kode departemen; `null` = pengurus inti (tanpa departemen). */
export const SHEET_BAGIAN: Record<string, string | null> = {
  topman: null,
  internal: 'INT',
  eksternal: 'EKS',
  rnd: 'RND',
  mikat: 'MIKAT',
  kaderisasi: 'KAD',
  kominfo: 'KOMINFO',
};

/** Urutan kolom sheet bagian, dipakai bila baris judul rusak (sheet Topman berjudul `#REF!`). */
export const KOLOM_BAWAAN = ['Nama Lengkap', 'NIM', 'Jabatan', 'Departemen', 'Alamat Rumah', 'Tanggal Lahir', 'Nomor WhatsApp', 'Nomor Darurat', 'Nama - Hubungan Kontak Darurat'];

const KUNCI_KOLOM = {
  nama: ['nama lengkap'],
  nim: ['nim'],
  jabatan: ['jabatan'],
  wa: ['nomor whatsapp', 'no whatsapp', 'nomor wa'],
  darurat: ['nomor darurat'],
  hubungan: ['nama - hubungan kontak darurat', 'nama hubungan kontak darurat'],
} as const;
export type KunciKolom = keyof typeof KUNCI_KOLOM;

const normal = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Indeks kolom per kunci dari baris judul; `null` bila judul tidak lengkap. */
export function petaKolom(judul: string[]): Record<KunciKolom, number> | null {
  const j = judul.map((x) => normal(x ?? ''));
  const hasil = {} as Record<KunciKolom, number>;
  for (const [k, alias] of Object.entries(KUNCI_KOLOM) as [KunciKolom, readonly string[]][]) {
    const i = j.findIndex((x) => alias.includes(x));
    if (i < 0) return null;
    hasil[k] = i;
  }
  return hasil;
}

/** "AMELIA NURPUSPITA DEWI" / "aqil mahtuf" → "Amelia Nurpuspita Dewi" / "Aqil Mahtuf". Spasi dirapikan. */
export function rapikanNama(nama: string): string {
  return nama
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((kata) =>
      kata
        .split(/([-'])/)
        .map((b) => (b === '-' || b === "'" ? b : b.charAt(0).toLocaleUpperCase('id') + b.slice(1).toLocaleLowerCase('id')))
        .join(''),
    )
    .join(' ');
}

/** NIM Informatika: digit ke-5–6 = tahun masuk (3337**24**0063 → 2024). */
export function angkatanDariNim(nim: string): number | null {
  if (!/^\d{10}$/.test(nim)) return null;
  const th = 2000 + Number(nim.slice(4, 6));
  return th >= 2015 && th <= 2100 ? th : null;
}

export interface PosisiAplikasi {
  role: Exclude<RoleCode, 'ADMIN' | 'BPH'>;
  /** Kode departemen untuk KADEPT/ANGGOTA, selain itu `null`. */
  departemen: string | null;
  /** Teks jabatan untuk Data Pengurus dan surat, mis. "Ketua Departemen Kaderisasi". */
  jabatan: string;
}

/**
 * Jabatan di berkas → peran aplikasi. Jabatan yang tidak dikenal DILEMPAR, bukan ditebak: peran
 * menentukan hak akses, jadi lebih baik impor berhenti daripada memberi hak yang salah.
 */
export function petakanJabatan(jabatanAsli: string, kodeDept: string | null, namaDept: (kode: string) => string): PosisiAplikasi {
  const j = normal(jabatanAsli);
  if (kodeDept === null) {
    const inti: [RegExp, PosisiAplikasi['role'], string][] = [
      [/^ketua (himpunan|umum)$/, 'KETUA', 'Ketua Himpunan'],
      [/^wakil ketua( himpunan| umum)?$/, 'WAKIL', 'Wakil Ketua Himpunan'],
      [/^sekretaris umum$/, 'SEKUM', 'Sekretaris Umum'],
      [/^sekretaris (1|i|satu)$/, 'SEKUM', 'Sekretaris 1'],
      [/^sekretaris (2|ii|dua)$/, 'SEKUM', 'Sekretaris 2'],
      [/^bendahara umum$/, 'BENDUM', 'Bendahara Umum'],
      [/^bendahara (1|i|satu)$/, 'BENDUM', 'Bendahara 1'],
      [/^bendahara (2|ii|dua)$/, 'BENDUM', 'Bendahara 2'],
    ];
    for (const [pola, role, jabatan] of inti) if (pola.test(j)) return { role, departemen: null, jabatan };
    throw new Error(`Jabatan inti tidak dikenal: "${jabatanAsli}"`);
  }
  const dept = namaDept(kodeDept);
  if (/^(ketua|kepala) (departemen|dept)/.test(j) || j === 'kadept') {
    return { role: 'KADEPT', departemen: kodeDept, jabatan: `Ketua Departemen ${dept}` };
  }
  if (/^(anggota|staff|staf)\b/.test(j)) return { role: 'ANGGOTA', departemen: kodeDept, jabatan: `Anggota Departemen ${dept}` };
  const divisi = /^divisi (.+)$/.exec(j);
  if (divisi) {
    return { role: 'ANGGOTA', departemen: kodeDept, jabatan: `Anggota Departemen ${dept} (Divisi ${rapikanNama(divisi[1] ?? '')})` };
  }
  throw new Error(`Jabatan departemen tidak dikenal: "${jabatanAsli}" (${kodeDept})`);
}

export interface OrangKabinet {
  sheet: string;
  baris: number;
  nama: string;
  nim: string;
  angkatan: number | null;
  posisi: PosisiAplikasi;
  whatsapp: string | null;
  darurat: { nomor: string; nomor_2: string | null; nama_hubungan: string } | null;
}

export interface MasalahBaris {
  sheet: string;
  baris: number;
  pesan: string;
}

/**
 * Satu baris sheet → OrangKabinet. Mengembalikan masalah (bukan melempar) untuk data yang tidak lengkap,
 * supaya semua masalah terlihat sekaligus sebelum apa pun ditulis.
 */
export function bacaBaris(
  sheet: string,
  baris: number,
  sel: string[],
  kolom: Record<KunciKolom, number>,
  kodeDept: string | null,
  namaDept: (kode: string) => string,
): OrangKabinet | MasalahBaris {
  const ambil = (k: KunciKolom) => (sel[kolom[k]] ?? '').trim();
  const nama = rapikanNama(ambil('nama'));
  const nim = ambil('nim').replace(/\s+/g, '');
  if (nama.length < 2) return { sheet, baris, pesan: 'Nama kosong' };
  if (!/^\d{10}$/.test(nim)) return { sheet, baris, pesan: `NIM "${nim}" bukan 10 digit` };
  let posisi: PosisiAplikasi;
  try {
    posisi = petakanJabatan(ambil('jabatan'), kodeDept, namaDept);
  } catch (e) {
    return { sheet, baris, pesan: (e as Error).message };
  }
  const [nomor, nomor2] = pisahNomor(ambil('darurat'));
  // U+FFFD = tanda pisah yang rusak saat ekspor form; diganti tanda hubung supaya teksnya tetap terbaca.
  const hubungan = ambil('hubungan').replace(/\uFFFD/g, '-').replace(/\s+/g, ' ');
  const darurat = nomor && hubungan.length >= 2 ? { nomor, nomor_2: nomor2 ?? null, nama_hubungan: hubungan.slice(0, 150) } : null;
  return { sheet, baris, nama, nim, angkatan: angkatanDariNim(nim), posisi, whatsapp: normalkanNomor(ambil('wa')), darurat };
}

/** Kata sandi awal yang mudah diketik di HP: 4 suku kata + 4 angka, mis. "ladimoku5821" (±38 bit). */
export function buatSandiAwal(acak: (n: number) => number): string {
  const konsonan = 'bdfghjklmnprstw';
  const vokal = 'aeiou';
  let s = '';
  for (let i = 0; i < 4; i++) s += konsonan[acak(konsonan.length)]! + vokal[acak(vokal.length)]!;
  for (let i = 0; i < 4; i++) s += String(acak(10));
  return s;
}
