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

/** Urutan ubin grid: yang berbagi layar lebih dulu, lalu diri sendiri, lalu urutan semula. Hanya peserta MASUK. */
export function urutanGrid(peserta: PesertaRapat[], saya: string): PesertaRapat[] {
  return peserta
    .filter((p) => p.status === 'MASUK')
    .map((p, i) => ({ p, i }))
    .sort((a, b) => Number(b.p.layar) - Number(a.p.layar) || Number(b.p.id === saya) - Number(a.p.id === saya) || a.i - b.i)
    .map((x) => x.p);
}

export interface TrekTarik {
  sesi: string;
  nama: string;
  rid?: 'h' | 'l';
}

export const kunciTrek = (t: { sesi: string; nama: string }) => `${t.sesi}/${t.nama}`;

/**
 * Rapat sampai sekian peserta: audio SEMUA peserta yang sudah menerbitkan mikrofon ditarik terus, termasuk yang sedang
 * membisu (trek bisu hanya mengirim senyap, hampir tanpa data). Saat mic dinyalakan suaranya langsung terdengar, tanpa
 * menunggu cek berkala + tarik ulang yang dulu bisa gagal sehingga "suara kadang tidak masuk". Rapat lebih besar hanya
 * menarik audio yang mic-nya menyala, supaya unduhan tetap ringan.
 */
export const AMBANG_AUDIO_SELALU = 30;

/**
 * Trek yang perlu ditarik dari SFU: audio peserta lain (lihat `AMBANG_AUDIO_SELALU`); video hanya untuk ubin di halaman
 * aktif (lapis `l`, atau `h` bila disorot); layar selalu. `rid` hanya diminta bila trek itu terbit dengan rid tersebut
 * (simulcast). `lepas` = kunci di `sudah` yang tidak direncanakan lagi.
 */
export function rencanaTarik(o: {
  saya: string;
  peserta: PesertaRapat[];
  halaman: number;
  sorot: string | null;
  sudah: string[];
}): { tarik: TrekTarik[]; lepas: string[] } {
  const diHalaman = new Set(halamanVideo(urutanGrid(o.peserta, o.saya), o.halaman).isi.map((p) => p.id));
  const tarik: TrekTarik[] = [];
  const audioSelalu = o.peserta.filter((p) => p.status === 'MASUK').length <= AMBANG_AUDIO_SELALU;
  for (const p of o.peserta) {
    if (p.id === o.saya || p.status !== 'MASUK' || !p.sesi_sfu) continue;
    for (const t of p.trek) {
      const ingin =
        t.jenis === 'audio' ? audioSelalu || p.mic : t.jenis === 'layar' ? p.layar : p.kamera && (diHalaman.has(p.id) || p.id === o.sorot);
      if (!ingin) continue;
      const rid: 'h' | 'l' = t.jenis === 'video' && p.id !== o.sorot ? 'l' : 'h';
      tarik.push({ sesi: p.sesi_sfu, nama: t.nama, ...(t.rid?.includes(rid) ? { rid } : {}) });
    }
  }
  const rencana = new Set(tarik.map(kunciTrek));
  return { tarik, lepas: o.sudah.filter((k) => !rencana.has(k)) };
}

/** Satu entri `tracks` jawaban Cloudflare `tracks/new`; galat per trek ada di `errorCode`/`errorDescription`. */
export interface TrekJawabanSfu {
  mid?: string;
  sessionId?: string;
  trackName?: string;
  errorCode?: string;
  errorDescription?: string;
}

/**
 * Pisahkan hasil tarik: trek sukses → pasangan [mid, kunci] untuk `ontrack`; trek bergalat atau tak dijawab → kunci yang
 * harus dilupakan supaya dicoba lagi pada pembaruan berikutnya.
 */
export function hasilTarik(
  diminta: Array<{ sesi: string; nama: string }>,
  jawaban: TrekJawabanSfu[],
): { peta: Array<[string, string]>; gagal: string[] } {
  const peta: Array<[string, string]> = [];
  const sukses = new Set<string>();
  for (const t of jawaban) {
    if (!t.mid || !t.sessionId || !t.trackName || t.errorCode) continue;
    const kunci = kunciTrek({ sesi: t.sessionId, nama: t.trackName });
    peta.push([t.mid, kunci]);
    sukses.add(kunci);
  }
  return { peta, gagal: diminta.map(kunciTrek).filter((k) => !sukses.has(k)) };
}
