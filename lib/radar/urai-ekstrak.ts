/**
 * Info lomba hybrid (ADR-082): bagian murni. Membaca meta halaman (caption & poster Instagram lewat
 * `og:*`), menyusun instruksi AI, dan merapikan jawaban AI menjadi draf form "Tambah lomba".
 * Tanpa jaringan dan tanpa modul server, sehingga `cekPoster` juga dipakai di browser.
 */

import { bersihTeks } from './urai-lomba';
import { htmlKeTeks, periksaUrl } from './validator';

export const POSTER_MAKS_BYTE = 4 * 1024 * 1024;
export const JENIS_POSTER = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Pesan galat untuk berkas poster, atau `null` bila boleh. */
export function cekPoster(b: { type: string; size: number }): string | null {
  if (!b.size) return 'Berkas poster kosong.';
  if (!(JENIS_POSTER as readonly string[]).includes(b.type)) return 'Poster harus berupa gambar JPG, PNG, atau WebP.';
  if (b.size > POSTER_MAKS_BYTE) return 'Ukuran poster maksimal 4 MB.';
  return null;
}

/** Teks polos: entitas HTML diurai, huruf gaya Unicode (𝗕𝗼𝗹𝗱 khas IG) dikembalikan ke huruf biasa. */
export const teksPolos = (s: string) => bersihTeks(s).normalize('NFKC');

export interface MetaHalaman {
  judul: string;
  deskripsi: string;
  /** URL absolut `og:image`, atau `null`. */
  gambar: string | null;
  /** Potongan teks halaman (tanpa skrip/gaya), maks. 6000 karakter. */
  teks: string;
}

function meta(html: string, nama: string): string {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const kunci = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (kunci?.toLowerCase() !== nama) continue;
    const isi = /\bcontent\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? /\bcontent\s*=\s*'([^']*)'/i.exec(tag)?.[1];
    if (isi !== undefined) return isi;
  }
  return '';
}

export function metaHalaman(html: string, dasar: string): MetaHalaman {
  const mentahGambar = meta(html, 'og:image').replace(/&amp;/g, '&').trim();
  let gambar: string | null = null;
  if (mentahGambar) {
    try {
      gambar = new URL(mentahGambar, dasar).toString();
    } catch {
      gambar = null;
    }
  }
  return {
    judul: teksPolos(meta(html, 'og:title')),
    deskripsi: teksPolos(meta(html, 'og:description') || meta(html, 'description')),
    gambar,
    teks: htmlKeTeks(html).normalize('NFKC').slice(0, 6000),
  };
}

export interface DrafLomba {
  nama: string;
  kategori: string;
  bidang: string;
  penyelenggara: string;
  keterangan: string;
  tenggat: string;
  tenggat_teks: string;
  tautan: string;
  catatan: string;
}

const KATEGORI = ['Internasional', 'Nasional', 'Regional', 'Lokal'];

/** Penanda yang juga dipakai penyedia palsu mode uji untuk mengenali permintaan ini. */
export const PENANDA_EKSTRAK = 'EKSTRAK_LOMBA';

export function instruksiEkstrak(hariIni: string, jenis: 'AKADEMIK' | 'NON_AKADEMIK'): string {
  return [
    `[${PENANDA_EKSTRAK}] Kamu membaca info lomba dari poster dan/atau caption media sosial untuk HMIF Center.`,
    `Hari ini ${hariIni}. Daftar ini untuk lomba ${jenis === 'AKADEMIK' ? 'akademik' : 'non-akademik (olahraga, seni, e-sport, dsb.)'}.`,
    'Balas HANYA satu objek JSON tanpa teks lain, dengan kunci:',
    '{"nama": string, "penyelenggara": string, "bidang": string, "kategori": "Internasional"|"Nasional"|"Regional"|"Lokal",',
    ' "tenggat": "YYYY-MM-DD" atau "", "tenggat_teks": string, "tautan": string, "keterangan": string, "mahasiswa": boolean}',
    '- nama: nama resmi lomba, tanpa emoji. Bila tidak terbaca, isi "".',
    '- tenggat: batas akhir PENDAFTARAN. Bila tahun tidak tertulis, pilih tahun terdekat setelah hari ini. Bila tidak ada, "".',
    '- tenggat_teks: tenggat seperti tertulis di poster (mis. "20 Desember 2026" atau "Gelombang 1: 5 Jan").',
    '- tautan: link pendaftaran/guidebook lengkap dengan https:// bila ada (bit.ly, linktr.ee, situs). Jangan mengarang.',
    '- keterangan: ringkas 1-4 kalimat: hadiah, biaya pendaftaran, sasaran peserta, tahapan penting.',
    '- mahasiswa: false HANYA bila jelas khusus siswa SD/SMP/SMA atau umum non-mahasiswa; selain itu true.',
    'Jangan menebak data yang tidak ada di poster/caption; kosongkan saja.',
  ].join('\n');
}

const potong = (v: unknown, maks: number) => (typeof v === 'string' ? teksPolos(v).slice(0, maks) : '');

function tanggalSah(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return '';
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : '';
}

function tautanSah(v: unknown): string {
  if (typeof v !== 'string' || !v.trim()) return '';
  const t = v.trim();
  const cek = periksaUrl(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
  return 'url' in cek ? cek.url : '';
}

/** `false` hanya bila AI tegas menyebut mahasiswa tidak boleh ikut (lomba khusus siswa sekolah). */
export function untukMahasiswa(teksAi: string): boolean {
  const awal = teksAi.indexOf('{');
  const akhir = teksAi.lastIndexOf('}');
  if (awal < 0 || akhir <= awal) return true;
  try {
    return (JSON.parse(teksAi.slice(awal, akhir + 1)) as { mahasiswa?: unknown }).mahasiswa !== false;
  } catch {
    return true;
  }
}

/** Jawaban AI → draf form. `null` bila bukan JSON atau nama lomba tidak terbaca. */
export function rapikanDraf(teksAi: string, { tautanAsal }: { tautanAsal: string; hariIni: string }): DrafLomba | null {
  const awal = teksAi.indexOf('{');
  const akhir = teksAi.lastIndexOf('}');
  if (awal < 0 || akhir <= awal) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(teksAi.slice(awal, akhir + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object') return null;
  const nama = potong(o.nama, 300);
  if (nama.length < 3) return null;
  const kategori = typeof o.kategori === 'string' && KATEGORI.includes(o.kategori) ? o.kategori : 'Nasional';
  return {
    nama,
    kategori,
    bidang: potong(o.bidang, 200),
    penyelenggara: potong(o.penyelenggara, 300),
    keterangan: potong(o.keterangan, 3000),
    tenggat: tanggalSah(o.tenggat),
    tenggat_teks: potong(o.tenggat_teks, 200),
    tautan: tautanSah(o.tautan) || tautanAsal,
    catatan: '',
  };
}
