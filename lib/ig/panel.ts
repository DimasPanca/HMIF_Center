/**
 * Panel pemantauan & kelola akun sumber Instagram (ADR-085, spec §9). SERVER-ONLY.
 * Respons panel tidak pernah memuat token, app secret, caption, atau URL media.
 */
import { z } from 'zod';

import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import type { Hasil } from '@/lib/departemen/konteks';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

import { bacaStatus, hitungAntrean, type HitunganAntrean } from './antrean';
import type { RingkasJalan } from './jalan';
import { igSiap, jadwalBerikutnya, konfigIg } from './konfig';

if (typeof window !== 'undefined') throw new Error('lib/ig/panel.ts adalah modul server-only.');

export const SkemaAkunIg = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .transform((u) => u.replace(/^@/, ''))
    .pipe(z.string().regex(/^[a-z0-9._]{1,30}$/, 'Username Instagram hanya huruf, angka, titik, dan garis bawah (maks. 30).')),
});
export const SkemaUbahAkunIg = SkemaAkunIg.extend({ aktif: z.boolean() });

export type StatusTokenPanel = 'SAH' | 'RUSAK' | 'TIDAK_DIPERIKSA' | 'BELUM_ADA';

export interface StatusPanelIg {
  siap: boolean;
  berjalanSejak: string | null;
  ambilTerakhirOk: string | null;
  jadwalBerikutnya: string | null;
  jedaSampai: string | null;
  token: { status: StatusTokenPanel; berlakuSampai: string | null; aksesDataSampai: string | null; sisaHari: number | null; galat: string | null };
  pakaiMeta: number | null;
  aiHariIni: { panggilan: number; visi: number; gagal: number; meta: number };
  antrean: HitunganAntrean;
  /** Antrean melebihi 2× anggaran AI per jalan: sebagian postingan bisa kedaluwarsa sebelum terbaca. */
  peringatanAntrean: boolean;
  akun: Array<{ username: string; aktif: boolean; terakhirOk: string | null; galat: string | null }>;
  gagal: Array<{ kode: string; akun: string; permalink: string; galat: string | null }>;
  jalanTerakhir: RingkasJalan | null;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export async function statusPanel(env: Record<string, string | undefined> = process.env): Promise<StatusPanelIg> {
  const k = konfigIg(env);
  const sekarang = new Date();
  const [s, antrean, pakai, akun, gagal] = await Promise.all([
    bacaStatus(),
    hitungAntrean(),
    db.$queryRaw<{ panggilan_ai: number; visi: number; gagal_ai: number; panggilan_meta: number }[]>`
      SELECT panggilan_ai, visi, gagal_ai, panggilan_meta FROM ig_pemakaian_harian WHERE tanggal = ${tanggalHariIniJakarta()}::date`,
    db.$queryRaw<{ username: string; aktif: boolean; terakhir_ambil_ok: Date | null; terakhir_galat: string | null }[]>`
      SELECT username, aktif, terakhir_ambil_ok, terakhir_galat FROM ig_akun_sumber ORDER BY created_at, username`,
    db.$queryRaw<{ kode: string; akun: string; permalink: string; galat: string | null }[]>`
      SELECT kode, akun, permalink, galat FROM ig_antrean WHERE status = 'GAGAL' ORDER BY selesai_pada DESC NULLS LAST LIMIT 20`,
  ]);
  const siap = igSiap(k);
  const t = s.token;
  const status: StatusTokenPanel = !siap ? 'BELUM_ADA' : t.sah === null ? 'TIDAK_DIPERIKSA' : t.sah ? 'SAH' : 'RUSAK';
  const p = pakai[0];
  // Token Page bisa abadi, tetapi Meta tetap memutus akses data pada `data_access_expires_at` (±90 hari):
  // peringatan mengikuti batas yang paling dulu tiba.
  const batasToken = [t.berlakuSampai, t.aksesDataSampai]
    .filter((d): d is Date => d instanceof Date)
    .sort((x, y) => x.getTime() - y.getTime())[0];
  return {
    siap,
    berjalanSejak: iso(s.berjalanSejak),
    ambilTerakhirOk: iso(s.ambilTerakhirOk),
    jadwalBerikutnya: iso(jadwalBerikutnya(k.jadwal, sekarang)),
    jedaSampai: s.jedaSampai && s.jedaSampai > sekarang ? s.jedaSampai.toISOString() : null,
    token: {
      status,
      berlakuSampai: iso(t.berlakuSampai),
      aksesDataSampai: iso(t.aksesDataSampai),
      sisaHari: batasToken ? Math.ceil((batasToken.getTime() - sekarang.getTime()) / 86_400_000) : null,
      galat: t.galat,
    },
    pakaiMeta: s.pakaiMeta?.persen ?? null,
    aiHariIni: { panggilan: p?.panggilan_ai ?? 0, visi: p?.visi ?? 0, gagal: p?.gagal_ai ?? 0, meta: p?.panggilan_meta ?? 0 },
    antrean,
    peringatanAntrean: antrean.antre > 2 * k.maksAi,
    akun: akun.map((a) => ({ username: a.username, aktif: a.aktif, terakhirOk: iso(a.terakhir_ambil_ok), galat: a.terakhir_galat })),
    gagal,
    jalanTerakhir: (s.jalanTerakhir as RingkasJalan | null) ?? null,
  };
}

const pesanZod = (e: z.ZodError) => e.issues[0]?.message ?? 'Data tidak valid.';

export async function tambahAkun(tx: TxKlien, body: unknown, oleh: string | null, maksAkun: number): Promise<Hasil<{ username: string }>> {
  const v = SkemaAkunIg.safeParse(body);
  if (!v.success) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: pesanZod(v.error) };
  const { username } = v.data;
  const [n] = await tx.$queryRaw<{ aktif: number; ada: boolean }[]>`
    SELECT count(*) FILTER (WHERE aktif)::int AS aktif, bool_or(username = ${username}) AS ada FROM ig_akun_sumber`;
  if (n?.ada) return { ok: false, kode: 'DUPLIKAT', pesan: `@${username} sudah ada di daftar sumber.` };
  if ((n?.aktif ?? 0) >= maksAkun)
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: `Maksimal ${maksAkun} akun aktif. Nonaktifkan akun lain dulu.` };
  await tx.$executeRaw`INSERT INTO ig_akun_sumber (username, ditambah_oleh) VALUES (${username}, ${oleh}::uuid)`;
  return { ok: true, nilai: { username } };
}

export async function ubahAkun(tx: TxKlien, body: unknown, maksAkun = Infinity): Promise<Hasil<{ username: string; aktif: boolean }>> {
  const v = SkemaUbahAkunIg.safeParse(body);
  if (!v.success) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: pesanZod(v.error) };
  const { username, aktif } = v.data;
  if (aktif) {
    const [n] = await tx.$queryRaw<{ aktif: number }[]>`
      SELECT count(*)::int AS aktif FROM ig_akun_sumber WHERE aktif AND username <> ${username}`;
    if ((n?.aktif ?? 0) >= maksAkun)
      return { ok: false, kode: 'VALIDASI_GAGAL', pesan: `Maksimal ${maksAkun} akun aktif. Nonaktifkan akun lain dulu.` };
  }
  const ubah = await tx.$executeRaw`UPDATE ig_akun_sumber SET aktif = ${aktif} WHERE username = ${username}`;
  if (!ubah) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: `@${username} tidak ada di daftar sumber.` };
  return { ok: true, nilai: { username, aktif } };
}

export async function cobaLagiPos(tx: TxKlien, kode: string): Promise<Hasil<{ kode: string }>> {
  const n = await tx.$executeRaw`
    UPDATE ig_antrean SET status = 'ANTRE', percobaan = 0, galat = NULL, selesai_pada = NULL
    WHERE kode = ${kode} AND status = 'GAGAL'`;
  return n ? { ok: true, nilai: { kode } } : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Postingan gagal tidak ditemukan.' };
}
