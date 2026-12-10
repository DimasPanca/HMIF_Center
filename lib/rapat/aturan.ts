/**
 * aturan — logika murni Rapat Daring (ADR-084): jeda cek, kuota, antrean tangan, halaman video, kursor.
 * Tanpa akses DB atau peramban; dipakai server & klien.
 */
import { KUOTA_HEMAT, KUOTA_TOLAK, type PesertaRapat, VIDEO_PER_HALAMAN } from './skema';

const JEDA_KECIL_MS = 2500;
const JEDA_BESAR_MS = 5000;
const JEDA_TERSEMBUNYI_MS = 8000;
const AMBANG_RAPAT_BESAR = 30;

/** Jeda cek keadaan: makin besar rapat makin jarang, supaya kuota panggilan Vercel aman. */
export function jedaCekMs(o: { jumlahPeserta: number; tersembunyi: boolean; hemat: boolean }): number {
  const dasar = o.tersembunyi ? JEDA_TERSEMBUNYI_MS : o.jumlahPeserta > AMBANG_RAPAT_BESAR ? JEDA_BESAR_MS : JEDA_KECIL_MS;
  return o.hemat ? dasar * 2 : dasar;
}

export function perkiraanPanggilan(detikPeserta: number, jedaMs: number): number {
  return Math.ceil((detikPeserta * 1000) / jedaMs);
}

export function statusKuota(total: number): 'NORMAL' | 'HEMAT' | 'TOLAK' {
  if (total >= KUOTA_TOLAK) return 'TOLAK';
  if (total >= KUOTA_HEMAT) return 'HEMAT';
  return 'NORMAL';
}

export function urutanTangan(p: PesertaRapat[]): PesertaRapat[] {
  return p
    .filter((x) => x.tangan_pada !== null)
    .sort((a, b) => Date.parse(a.tangan_pada!) - Date.parse(b.tangan_pada!));
}

export function nomorTangan(p: PesertaRapat[], id: string): number | null {
  const i = urutanTangan(p).findIndex((x) => x.id === id);
  return i < 0 ? null : i + 1;
}

export function halamanVideo<T>(daftar: T[], halaman: number, per = VIDEO_PER_HALAMAN): { isi: T[]; jumlahHalaman: number } {
  const jumlahHalaman = Math.max(1, Math.ceil(daftar.length / per));
  const h = Math.min(Math.max(1, Math.floor(halaman)), jumlahHalaman);
  return { isi: daftar.slice((h - 1) * per, h * per), jumlahHalaman };
}

const POLA_TAUTAN = /https?:\/\/[^\s<>"']+/g;

/** Memecah teks chat menjadi potongan biasa & tautan http(s) yang aman dijadikan link. */
export function potongTautan(teks: string): Array<{ teks: string; url?: string }> {
  const hasil: Array<{ teks: string; url?: string }> = [];
  let akhir = 0;
  for (const m of teks.matchAll(POLA_TAUTAN)) {
    const i = m.index ?? 0;
    if (i > akhir) hasil.push({ teks: teks.slice(akhir, i) });
    hasil.push({ teks: m[0], url: m[0] });
    akhir = i + m[0].length;
  }
  if (akhir < teks.length) hasil.push({ teks: teks.slice(akhir) });
  return hasil;
}

const AKSI_HOST = new Set(['izinkan', 'tolak', 'bisukan', 'keluarkan', 'cohost', 'voting_buat', 'voting_tutup', 'catat', 'akhiri']);

export function aksiHost(jenis: string): boolean {
  return AKSI_HOST.has(jenis);
}

export function buatKursor(revisi: number, pesan: number): string {
  return `${revisi}.${pesan}`;
}

export function uraiKursor(k: string | null): { revisi: number; pesan: number } {
  const m = k ? /^(-?\d+)\.(\d+)$/.exec(k) : null;
  return m ? { revisi: Number(m[1]), pesan: Number(m[2]) } : { revisi: -1, pesan: 0 };
}
