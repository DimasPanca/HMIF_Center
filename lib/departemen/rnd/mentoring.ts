/**
 * Mentoring lomba RnD (ADR-071). SERVER-ONLY.
 *
 * - Kandidat = lomba AKADEMIK periode aktif (dibagi dengan Internal) bertenggat minimal H-15.
 * - RnD memilih satu lomba per bulan. Aturan H-15 dicek di sini (`bolehDipilihMentoring`) dan di trigger
 *   database `fn_mentoring_h15`; satu-per-bulan dijaga indeks unik.
 * - Lomba dari penyelenggara tepercaya dan bertema hackathon/ML/AI/web didahulukan.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import { bolehDipilihMentoring, kunciBulan } from '@/lib/radar/aturan';
import { sisaHari } from '@/lib/radar/validator';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/rnd/mentoring.ts adalah modul server-only.');

/** Tema yang diprioritaskan pemilik: hackathon, ML, AI, web dev. */
const KATA_TEMA = [
  'hackathon',
  'machine learning',
  ' ml ',
  ' ai ',
  ' ai-',
  'kecerdasan buatan',
  'artificial',
  'data',
  'web',
  'software',
  'pemrograman',
  'programming',
  'competitive',
  'ctf',
  'ux',
];

export function cocokTemaTeknologi(teks: string): boolean {
  const t = ` ${teks.toLowerCase()} `;
  return KATA_TEMA.some((k) => t.includes(k));
}

/** Penyelenggara tepercaya yang cocok dengan nama/penyelenggara lomba (kata kunci dipisah koma). */
export function cocokTepercaya(
  lomba: { nama: string; penyelenggara: string },
  daftar: readonly { nama: string; kata_kunci: string }[],
): string | null {
  const teks = `${lomba.nama} ${lomba.penyelenggara}`.toLowerCase();
  for (const p of daftar) {
    const kunci = (p.kata_kunci || p.nama)
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k.length >= 3);
    if (kunci.some((k) => teks.includes(k))) return p.nama;
  }
  return null;
}

export interface KandidatMentoring {
  id: string;
  nama: string;
  bidang: string;
  penyelenggara: string;
  tenggat: string;
  sisa_hari: number;
  tautan: string;
  tepercaya: string | null;
  tema_teknologi: boolean;
}

export async function daftarKandidat(konteks: Konteks): Promise<KandidatMentoring[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'RND')) return null;
  const hariIni = tanggalHariIniJakarta();
  const [lomba, tepercaya] = await Promise.all([
    db.$queryRaw<
      {
        id: string;
        nama: string;
        bidang: string;
        penyelenggara: string;
        tenggat: Date;
        tautan: string;
      }[]
    >`
      SELECT id::text, nama, bidang, penyelenggara, tenggat, tautan FROM lomba
      WHERE periode_id = ${konteks.periodeId}::uuid AND jenis = 'AKADEMIK' AND status <> 'DITOLAK'
        AND tenggat >= ${hariIni}::date + 15
        AND NOT EXISTS (SELECT 1 FROM mentoring_lomba m WHERE m.lomba_id = lomba.id AND m.status <> 'BATAL')
      ORDER BY tenggat
      LIMIT 200`,
    db.$queryRaw<
      { nama: string; kata_kunci: string }[]
    >`SELECT nama, kata_kunci FROM penyelenggara_tepercaya`,
  ]);
  return lomba
    .map((l) => {
      const tenggat = l.tenggat.toISOString().slice(0, 10);
      return {
        ...l,
        tenggat,
        sisa_hari: sisaHari(tenggat, hariIni) ?? 0,
        tepercaya: cocokTepercaya(l, tepercaya),
        tema_teknologi: cocokTemaTeknologi(`${l.nama} ${l.bidang}`),
      };
    })
    .sort(
      (a, b) =>
        Number(Boolean(b.tepercaya)) - Number(Boolean(a.tepercaya)) ||
        Number(b.tema_teknologi) - Number(a.tema_teknologi) ||
        a.tenggat.localeCompare(b.tenggat),
    );
}

export const STATUS_MENTORING = ['DIPILIH', 'BERJALAN', 'SELESAI', 'BATAL'] as const;
export type StatusMentoring = (typeof STATUS_MENTORING)[number];

export interface Mentoring {
  id: string;
  bulan: string;
  lomba_id: string;
  lomba: string;
  penyelenggara: string;
  tenggat: string | null;
  tautan: string;
  alasan: string;
  pembimbing: string;
  status: StatusMentoring;
  jumlah_tim: number;
  hasil: string;
  pemilih: string | null;
}

export async function daftarMentoring(konteks: Konteks): Promise<Mentoring[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'RND')) return null;
  const baris = await db.$queryRaw<
    (Omit<Mentoring, 'bulan' | 'tenggat'> & { bulan: Date; tenggat: Date | null })[]
  >`
    SELECT m.id::text, m.bulan, m.lomba_id::text, l.nama AS lomba, l.penyelenggara, l.tenggat, l.tautan,
           m.alasan, m.pembimbing, m.status, m.jumlah_tim, m.hasil, u.nama_lengkap AS pemilih
    FROM mentoring_lomba m
    JOIN lomba l ON l.id = m.lomba_id
    LEFT JOIN app_user u ON u.id = m.dibuat_oleh
    WHERE m.periode_id = ${konteks.periodeId}::uuid
    ORDER BY m.bulan DESC, m.created_at DESC`;
  return baris.map((b) => ({
    ...b,
    bulan: b.bulan.toISOString().slice(0, 7),
    tenggat: b.tenggat ? b.tenggat.toISOString().slice(0, 10) : null,
  }));
}

const tolak = {
  ok: false as const,
  kode: 'DILARANG' as const,
  pesan: 'Hanya pengurus RnD yang mengatur mentoring lomba.',
};

export const SkemaPilih = z.object({
  lomba_id: z.uuid('Pilih lombanya.'),
  alasan: z.string().trim().max(2000).default(''),
  pembimbing: z.string().trim().max(200).default(''),
});

export async function pilihMentoring(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'RND')) return tolak;
  const p = SkemaPilih.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const hariIni = tanggalHariIniJakarta();
  const bulan = `${kunciBulan(hariIni)}-01`;
  const [l] = await tx.$queryRaw<{ tenggat: Date | null; jenis: string }[]>`
    SELECT tenggat, jenis FROM lomba WHERE id = ${p.data.lomba_id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!l || l.jenis !== 'AKADEMIK')
    return {
      ok: false,
      kode: 'TIDAK_DITEMUKAN',
      pesan: 'Lomba akademik tidak ditemukan di periode ini.',
    };
  if (!l.tenggat)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: 'Lomba ini belum punya tanggal tenggat. Isi tenggatnya dulu.',
    };
  const cek = bolehDipilihMentoring(l.tenggat.toISOString().slice(0, 10), hariIni);
  if (!cek.boleh) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: cek.alasan };
  const [ada] = await tx.$queryRaw<{ lomba: string }[]>`
    SELECT l.nama AS lomba FROM mentoring_lomba m JOIN lomba l ON l.id = m.lomba_id
    WHERE m.periode_id = ${konteks.periodeId}::uuid AND m.bulan = ${bulan}::date AND m.status <> 'BATAL'`;
  if (ada)
    return {
      ok: false,
      kode: 'DUPLIKAT',
      pesan: `Bulan ini sudah memilih "${ada.lomba}". Batalkan dulu bila ingin mengganti.`,
    };
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO mentoring_lomba (periode_id, bulan, lomba_id, alasan, pembimbing, dibuat_oleh)
    VALUES (${konteks.periodeId}::uuid, ${bulan}::date, ${p.data.lomba_id}::uuid, ${p.data.alasan},
            ${p.data.pembimbing}, ${konteks.sesi.userId}::uuid)
    RETURNING id::text`;
  return { ok: true, nilai: { id: b!.id } };
}

export const SkemaUbahMentoring = z.object({
  status: z.enum(STATUS_MENTORING),
  pembimbing: z.string().trim().max(200).default(''),
  jumlah_tim: z.coerce.number().int().min(0).max(100).default(0),
  hasil: z.string().trim().max(2000).default(''),
});

export async function ubahMentoring(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
  masukan: unknown,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'RND')) return tolak;
  const p = SkemaUbahMentoring.safeParse(masukan);
  if (!p.success || !z.uuid().safeParse(id).success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error?.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const d = p.data;
  const n = await tx.$executeRaw`
    UPDATE mentoring_lomba SET status = ${d.status}, pembimbing = ${d.pembimbing}, jumlah_tim = ${d.jumlah_tim}::int,
      hasil = ${d.hasil}
    WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  return n
    ? { ok: true, nilai: { id } }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Mentoring tidak ditemukan.' };
}
