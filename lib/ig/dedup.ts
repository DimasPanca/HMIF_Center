/**
 * Deduplikasi bertingkat info lomba dari Instagram (ADR-085, spec §6). Murni, tanpa jaringan/DB.
 *
 * Tingkat postingan: kode/permalink (di antrean) dan hash caption yang dinormalkan.
 * Tingkat lomba: nama inti + penyelenggara (kemiripan trigram), edisi, periode pendaftaran, tenggat →
 * LOMBA_BARU / PERPANJANG / DIPERBARUI / REPOST.
 */
import { createHash } from 'node:crypto';

import { teksPolos } from '@/lib/radar/urai-ekstrak';

export interface CalonLomba {
  nama: string;
  penyelenggara: string;
  edisi: string | null;
  buka_daftar: string | null;
  tenggat: string | null;
  /** Nilai kolom detail dari AI (kosong = tidak diketahui), untuk mengisi kolom kosong lomba lama. */
  detail: Record<string, string>;
}

export interface LombaAda {
  id: string;
  nama: string;
  penyelenggara: string;
  edisi: string | null;
  buka_daftar: string | null;
  tenggat: string | null;
  status: string;
  /** Nama kolom detail yang masih kosong di lomba ini. */
  kosong: string[];
}

export type Keputusan =
  | { hasil: 'LOMBA_BARU' }
  | { hasil: 'PERPANJANG' | 'DIPERBARUI' | 'REPOST'; lombaId: string; isi: string[] };

const AMBANG_NAMA = 0.85;
const AMBANG_NAMA_LONGGAR = 0.7;
const AMBANG_PENYELENGGARA = 0.7;
/** Penyelenggara keduanya terisi dan semirip ini atau kurang → lomba berbeda walau namanya sama (review C-2). */
const AMBANG_PENYELENGGARA_BEDA = 0.4;
/** Caption ternormalisasi lebih pendek dari ini terlalu umum untuk menandai repost (review C-1). */
const MIN_CAPTION_KUNCI = 40;
const JARAK_EDISI_HARI = 120;

export function normalCaption(s: string): string {
  return teksPolos(s)
    .toLowerCase()
    .replace(/https?:\/\/\S+|www\.\S+/g, ' ')
    .replace(/[#@][\p{L}\p{N}_.]+/gu, ' ')
    .replace(/[^\p{L}\p{N}/ ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const hashCaption = (s: string) => createHash('sha256').update(normalCaption(s)).digest('hex');

/**
 * Kunci repost untuk antrean: hash caption ternormalisasi, atau '' bila caption terlalu pendek/umum
 * ("Link di bio! #lomba", hanya tagar & emoji) sehingga dua lomba berbeda tidak dianggap repost.
 */
export const kunciCaption = (s: string) => (normalCaption(s).length < MIN_CAPTION_KUNCI ? '' : hashCaption(s));

const ROMAWI: Record<string, number> = {
  ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15,
  xvi: 16, xvii: 17, xviii: 18, xix: 19, xx: 20,
};
const KATA_UMUM = new Set([
  'lomba', 'kompetisi', 'competition', 'contest', 'national', 'nasional', 'international', 'internasional',
  'tingkat', 'se', 'indonesia', 'the', 'of', 'annual', 'tahunan', 'mahasiswa', 'event',
]);

function rapikan(s: string): string {
  return teksPolos(s).toLowerCase().replace(/[^\p{L}\p{N}. ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Edisi yang terbaca, bertipe: `'2026'` (tahun) atau `'ke-N'` (urutan: "ke-19", "5th", "8.0", "III").
 * Romawi satu huruf (I, V, X) diabaikan karena terlalu sering bukan edisi.
 */
export function edisiDari(...teks: string[]): string | null {
  let tahun: string | null = null;
  for (const t of teks) {
    const s = rapikan(t);
    const ke = /\bke ?(\d{1,3})\b/.exec(s) ?? /\b(\d{1,3})(?:st|nd|rd|th)\b/.exec(s) ?? /\b(\d{1,2})\.0\b/.exec(s);
    if (ke) return `ke-${Number(ke[1])}`;
    const romawi = s.split(' ').find((k) => ROMAWI[k]);
    if (romawi) return `ke-${ROMAWI[romawi]}`;
    tahun ??= /\b(20[2-3]\d)\b/.exec(s)?.[1] ?? null;
  }
  return tahun;
}

export function namaInti(nama: string): string {
  return rapikan(nama)
    .replace(/\bke ?\d{1,3}\b/g, ' ')
    .replace(/\b\d{1,3}(?:st|nd|rd|th)\b/g, ' ')
    .replace(/\b\d{1,2}\.\d\b/g, ' ')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .split(' ')
    .filter((k) => k && k !== '.' && !KATA_UMUM.has(k) && !ROMAWI[k])
    .join(' ');
}

function trigram(s: string): Set<string> {
  const t = ` ${s.replace(/\s+/g, ' ').trim()} `;
  const g = new Set<string>();
  if (t.trim().length === 0) return g;
  for (let i = 0; i < t.length - 2; i++) g.add(t.slice(i, i + 3));
  return g;
}

/** Jaccard trigram karakter, 0–1. */
export function mirip(a: string, b: string): number {
  const x = trigram(a);
  const y = trigram(b);
  if (!x.size || !y.size) return 0;
  let sama = 0;
  for (const g of x) if (y.has(g)) sama++;
  return sama / (x.size + y.size - sama);
}

const jenisEdisi = (e: string) => (e.startsWith('ke-') ? 'urutan' : 'tahun');
const hari = (t: string) => Date.parse(`${t}T00:00:00Z`) / 86_400_000;

function periode(l: { buka_daftar: string | null; tenggat: string | null }): [number, number] | null {
  const a = l.buka_daftar ?? l.tenggat;
  const b = l.tenggat ?? l.buka_daftar;
  return a && b ? [hari(a), hari(b)] : null;
}

function edisiLain(c: CalonLomba, l: LombaAda): boolean {
  if (c.edisi && l.edisi && jenisEdisi(c.edisi) === jenisEdisi(l.edisi) && c.edisi !== l.edisi) return true;
  const p = periode(c);
  const q = periode(l);
  if (!p || !q) return false;
  const jarak = p[0] > q[1] ? p[0] - q[1] : q[0] > p[1] ? q[0] - p[1] : 0;
  return jarak > JARAK_EDISI_HARI;
}

export function putuskan(calon: CalonLomba, ada: LombaAda[]): Keputusan {
  const inti = namaInti(calon.nama);
  const peny = rapikan(calon.penyelenggara);
  let terbaik: { l: LombaAda; skor: number } | null = null;
  for (const l of ada) {
    if (l.status === 'DITOLAK') continue;
    const skor = mirip(inti, namaInti(l.nama));
    const penyMirip = peny && l.penyelenggara ? mirip(peny, rapikan(l.penyelenggara)) : 0;
    const penyBeda = Boolean(peny && l.penyelenggara) && penyMirip < AMBANG_PENYELENGGARA_BEDA;
    const cocok = !penyBeda && (skor >= AMBANG_NAMA || (skor >= AMBANG_NAMA_LONGGAR && penyMirip >= AMBANG_PENYELENGGARA));
    if (!cocok || edisiLain(calon, l)) continue;
    if (!terbaik || skor > terbaik.skor) terbaik = { l, skor };
  }
  if (!terbaik) return { hasil: 'LOMBA_BARU' };
  const l = terbaik.l;
  if (calon.tenggat && l.tenggat && calon.tenggat > l.tenggat) return { hasil: 'PERPANJANG', lombaId: l.id, isi: ['tenggat'] };
  const isi = l.kosong.filter((k) => (calon.detail[k] ?? '').trim() !== '');
  if (!l.tenggat && calon.tenggat) isi.unshift('tenggat');
  return isi.length ? { hasil: 'DIPERBARUI', lombaId: l.id, isi } : { hasil: 'REPOST', lombaId: l.id, isi: [] };
}
