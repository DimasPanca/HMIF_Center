/**
 * skema — Rapat Daring (ADR-084): konstanta, skema Zod, dan tipe yang dipakai bersama klien & server (K-04).
 * Modul murni tanpa akses DB, aman diimpor komponen klien.
 */
import { z } from 'zod';

export const MAKS_PESERTA = 100;
export const VIDEO_PER_HALAMAN = 16;
export const MAKS_DURASI_MENIT = 240;
export const KOSONG_AKHIRI_MENIT = 10;
export const KADALUARSA_PESERTA_DETIK = 25;
export const KUOTA_HEMAT = 300_000;
export const KUOTA_TOLAK = 500_000;
export const RETENSI_HARI = 30;
export const REAKSI = ['👍', '👏', '😂', '❤️', '🎉'] as const;
export const KODE_RAPAT = /^hmf-[a-z2-9]{4}-[a-z2-9]{2}$/;

// Tanpa huruf/angka yang mudah tertukar (i, l, o, 0, 1) karena kode bisa didiktekan lewat suara.
const HURUF_KODE = 'abcdefghjkmnpqrstuvwxyz23456789';

const acakAman = (): number => (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32;

/** Kode rapat pendek acak, mis. `hmf-k3x9-p2`. */
export function buatKodeRapat(acak: () => number = acakAman): string {
  const ambil = (n: number) =>
    Array.from({ length: n }, () => HURUF_KODE[Math.floor(acak() * HURUF_KODE.length)] ?? 'a').join('');
  return `hmf-${ambil(4)}-${ambil(2)}`;
}

const teks = (min: number, maks: number) => z.string().trim().min(min).max(maks);

export const SkemaBuatRapat = z.object({
  judul: teks(1, 120),
  departemen_id: z.uuid().nullish(),
});

export const SkemaGabungTamu = z.object({ nama: teks(2, 60) });

export const SkemaTrek = z.object({
  nama: z.string().min(1).max(64),
  jenis: z.enum(['audio', 'video', 'layar']),
  rid: z.array(z.string().min(1).max(8)).max(4).optional(),
});
export type TrekPeserta = z.infer<typeof SkemaTrek>;

const idPeserta = z.object({ peserta_id: z.uuid() });

export const SkemaAksi = z.discriminatedUnion('jenis', [
  z.object({ jenis: z.literal('chat'), teks: teks(1, 1000) }),
  z.object({ jenis: z.literal('reaksi'), emoji: z.enum(REAKSI) }),
  z.object({ jenis: z.literal('tangan'), naik: z.boolean() }),
  z.object({ jenis: z.literal('perangkat'), mic: z.boolean(), kamera: z.boolean(), layar: z.boolean() }),
  z.object({ jenis: z.literal('trek'), sesi_sfu: z.string().min(1).max(100), trek: z.array(SkemaTrek).max(3) }),
  idPeserta.extend({ jenis: z.literal('izinkan') }),
  idPeserta.extend({ jenis: z.literal('tolak') }),
  idPeserta.extend({ jenis: z.literal('bisukan') }),
  idPeserta.extend({ jenis: z.literal('keluarkan') }),
  idPeserta.extend({ jenis: z.literal('cohost'), nilai: z.boolean() }),
  z.object({ jenis: z.literal('voting_buat'), pertanyaan: teks(1, 200), opsi: z.array(teks(1, 80)).min(2).max(6) }),
  z.object({ jenis: z.literal('voting_pilih'), voting_id: z.uuid(), opsi: z.number().int().min(0) }),
  z.object({ jenis: z.literal('voting_tutup'), voting_id: z.uuid() }),
  z.object({ jenis: z.literal('catat'), nyala: z.boolean() }),
  z.object({ jenis: z.literal('catat_tak_didukung') }),
  z.object({ jenis: z.literal('keluar') }),
  z.object({ jenis: z.literal('akhiri') }),
]);
export type AksiRapat = z.infer<typeof SkemaAksi>;
export type JenisAksi = AksiRapat['jenis'];

export const SkemaTranskrip = z.object({
  potongan: z
    .array(z.object({ teks: teks(1, 2000), mulai_pada: z.iso.datetime({ offset: true }) }))
    .min(1)
    .max(30),
});

export type PeranRapat = 'HOST' | 'COHOST' | 'PESERTA';
export type StatusPeserta = 'LOBI' | 'MASUK' | 'KELUAR' | 'DITOLAK';

export interface PesertaRapat {
  id: string;
  nama: string;
  peran: PeranRapat;
  tamu: boolean;
  status: StatusPeserta;
  mic: boolean;
  kamera: boolean;
  layar: boolean;
  tangan_pada: string | null;
  sesi_sfu: string | null;
  trek: TrekPeserta[];
  dibisukan_pada: string | null;
  catat_didukung: boolean;
}

export interface PesanRapat {
  id: number;
  peserta_id: string | null;
  nama: string;
  jenis: 'CHAT' | 'REAKSI' | 'SISTEM';
  isi: string;
  dibuat_pada: string;
}

export interface VotingRapat {
  id: string;
  pertanyaan: string;
  opsi: string[];
  jumlah: number[];
  terbuka: boolean;
  pilihan_saya: number | null;
}

export interface KeadaanRapat {
  rapat: {
    kode: string;
    judul: string;
    status: 'AKTIF' | 'SELESAI';
    mulai_pada: string;
    catat: boolean;
    jeda_ms: number;
    hemat: boolean;
  };
  saya: { id: string; peran: PeranRapat; status: StatusPeserta };
  /** `null` = tidak berubah sejak kursor. */
  peserta: PesertaRapat[] | null;
  pesan: PesanRapat[];
  /** `null` = tidak berubah sejak kursor. */
  voting: VotingRapat[] | null;
  kursor: string;
}
