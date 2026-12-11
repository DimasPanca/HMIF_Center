/**
 * Konfigurasi impor lomba dari Instagram Graph API (ADR-085). Semua angka bisa diubah lewat env dan
 * bukan batas resmi Meta; nilai di luar batas aman kembali ke bawaan. Rahasia (token, app secret) hanya
 * dibaca di server dan tidak pernah dikirim ke klien atau log.
 */
import { z } from 'zod';

export interface KonfigIg {
  versi: string;
  igId: string | null;
  token: string | null;
  appId: string | null;
  appSecret: string | null;
  maksAkun: number;
  posPertama: number;
  posBerkala: number;
  maksAi: number;
  /** Jumlah postingan yang dibaca AI bersamaan dalam satu jalan. */
  paralel: number;
  detikCron: number;
  detikTombol: number;
  ambangKeyakinan: number;
  ambangKuota: number;
  jadwal: string;
}

type Env = Record<string, string | undefined>;

const bulat = (bawaan: number, min: number, maks: number) =>
  z.coerce.number().int().min(min).max(maks).catch(bawaan);
const pecahan = (bawaan: number, min: number, maks: number) =>
  z.coerce.number().min(min).max(maks).catch(bawaan);
/** Nilai env kosong diperlakukan sebagai tidak diisi (bukan angka 0). */
const ambil = (env: Env, k: string) => (env[k]?.trim() ? env[k]!.trim() : undefined);
const rahasia = (env: Env, k: string) => ambil(env, k) ?? null;

export function konfigIg(env: Env = process.env): KonfigIg {
  const versi = ambil(env, 'META_GRAPH_API_VERSION');
  const igId = ambil(env, 'INSTAGRAM_BUSINESS_ACCOUNT_ID');
  return {
    versi: versi && /^v\d{1,2}\.\d$/.test(versi) ? versi : 'v27.0',
    igId: igId && /^\d{5,25}$/.test(igId) ? igId : null,
    token: rahasia(env, 'INSTAGRAM_ACCESS_TOKEN'),
    appId: rahasia(env, 'META_APP_ID'),
    appSecret: rahasia(env, 'META_APP_SECRET'),
    maksAkun: bulat(10, 1, 30).parse(ambil(env, 'IG_MAKS_AKUN')),
    posPertama: bulat(100, 10, 200).parse(ambil(env, 'IG_POS_PERTAMA')),
    posBerkala: bulat(25, 5, 100).parse(ambil(env, 'IG_POS_BERKALA')),
    maksAi: bulat(90, 1, 300).parse(ambil(env, 'IG_MAKS_AI_PER_JALAN')),
    paralel: bulat(3, 1, 6).parse(ambil(env, 'IG_PARALEL')),
    detikCron: bulat(150, 30, 270).parse(ambil(env, 'IG_MAKS_DETIK_CRON')),
    detikTombol: bulat(240, 30, 280).parse(ambil(env, 'IG_MAKS_DETIK_TOMBOL')),
    ambangKeyakinan: pecahan(0.7, 0, 1).parse(ambil(env, 'IG_AMBANG_KEYAKINAN')),
    ambangKuota: bulat(80, 10, 95).parse(ambil(env, 'IG_AMBANG_KUOTA_META')),
    jadwal: ambil(env, 'IG_JADWAL') ?? '0 1 * * *',
  };
}

export const igSiap = (k: KonfigIg) => Boolean(k.token && k.igId);

/**
 * Waktu jalan berikutnya untuk jadwal cron harian `m h * * *` (UTC, seperti Vercel Cron). Bentuk lain
 * `null` — panel lalu tidak menampilkan jadwal.
 */
export function jadwalBerikutnya(jadwal: string, dari: Date): Date | null {
  const m = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(jadwal.trim());
  if (!m) return null;
  const menit = Number(m[1]);
  const jam = Number(m[2]);
  if (menit > 59 || jam > 23) return null;
  const t = new Date(
    Date.UTC(dari.getUTCFullYear(), dari.getUTCMonth(), dari.getUTCDate(), jam, menit),
  );
  if (t <= dari) t.setUTCDate(t.getUTCDate() + 1);
  return t;
}
