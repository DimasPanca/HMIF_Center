/**
 * Mitra perusahaan Departemen Eksternal (ADR-067). SERVER-ONLY.
 *
 * - Perusahaan yang pernah dikunjungi HMIF dan rekomendasi tujuan company visit / sponsor.
 * - Bukti kampus: tautan yang menunjukkan kampus lain pernah company visit ke / disponsori perusahaan
 *   itu. Server membuka tautannya dan memastikan NAMA PERUSAHAAN dan NAMA KAMPUS tertulis di sana.
 *   Rekomendasi sponsor WAJIB punya bukti (keputusan pemilik); bukti yang ditolak validator tidak
 *   disimpan sama sekali.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';
import {
  kunciDuplikat,
  periksaUrl,
  validasiKlaim,
  type HasilValidasi,
} from '@/lib/radar/validator';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/eksternal/mitra.ts adalah modul server-only.');

const teks = (maks: number) => z.string().trim().max(maks).default('');

export const SkemaMitra = z.object({
  nama: z.string().trim().min(2, 'Isi nama perusahaan.').max(200),
  lokasi: teks(200),
  bidang: teks(200),
  situs: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v ? v : null)),
  narahubung: teks(500),
  catatan: teks(2000),
  status: z.enum(['DIKUNJUNGI', 'REKOMENDASI']).default('REKOMENDASI'),
  tanggal_kunjungan: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  untuk_comvis: z.boolean().default(true),
  untuk_sponsor: z.boolean().default(false),
});

export const SkemaBukti = z.object({
  jenis: z.enum(['COMVIS', 'SPONSOR']),
  kampus: z.string().trim().min(2, 'Isi nama kampus.').max(200),
  keterangan: teks(500),
  tautan: z.string().trim().min(1, 'Tautan bukti wajib diisi.').max(1000),
});

export interface Bukti {
  id: string;
  jenis: 'COMVIS' | 'SPONSOR';
  kampus: string;
  keterangan: string;
  tautan: string;
  status: 'LULUS' | 'PERLU_CEK_MANUAL' | 'TERVERIFIKASI';
  kutipan: string | null;
}

export interface Mitra {
  id: string;
  nama: string;
  lokasi: string;
  bidang: string;
  situs: string | null;
  narahubung: string;
  catatan: string;
  status: 'DIKUNJUNGI' | 'REKOMENDASI';
  tanggal_kunjungan: string | null;
  untuk_comvis: boolean;
  untuk_sponsor: boolean;
  /** MANUAL = isian pengurus; KANDIDAT_AI = ditemukan radar otomatis (ADR-075). */
  asal: 'MANUAL' | 'KANDIDAT_AI';
  periode_lalu: boolean;
  bukti: Bukti[];
}

/** Semua mitra periode aktif + perusahaan yang dikunjungi di periode lalu (riwayat, baca saja). */
export async function daftarMitra(konteks: Konteks): Promise<Mitra[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'EKS')) return null;
  const baris = await db.$queryRaw<
    (Omit<Mitra, 'bukti' | 'tanggal_kunjungan'> & { tanggal_kunjungan: Date | null })[]
  >`
    SELECT id::text, nama, lokasi, bidang, situs, narahubung, catatan, status, tanggal_kunjungan, untuk_comvis, untuk_sponsor,
           asal, (periode_id <> ${konteks.periodeId}::uuid) AS periode_lalu
    FROM mitra_perusahaan
    WHERE (periode_id = ${konteks.periodeId}::uuid OR status = 'DIKUNJUNGI') AND asal <> 'DITOLAK'
    ORDER BY (status = 'DIKUNJUNGI') DESC, tanggal_kunjungan DESC NULLS LAST, nama
    LIMIT 1000`;
  const ids = baris.map((b) => b.id);
  const bukti = ids.length
    ? await db.$queryRaw<
        (Omit<Bukti, 'kutipan'> & { mitra_id: string; validasi: HasilValidasi | null })[]
      >`
        SELECT id::text, mitra_id::text, jenis, kampus, keterangan, tautan, status, validasi
        FROM bukti_kampus WHERE mitra_id = ANY(${ids}::uuid[]) ORDER BY created_at`
    : [];
  return baris.map((b) => ({
    ...b,
    tanggal_kunjungan: b.tanggal_kunjungan ? b.tanggal_kunjungan.toISOString().slice(0, 10) : null,
    bukti: bukti
      .filter((x) => x.mitra_id === b.id)
      .map((x) => ({
        id: x.id,
        jenis: x.jenis,
        kampus: x.kampus,
        keterangan: x.keterangan,
        tautan: x.tautan,
        status: x.status,
        kutipan: x.validasi?.bukti?.find((k) => k.ditemukan && k.kutipan)?.kutipan ?? null,
      })),
  }));
}

type Tolak = Extract<Hasil<never>, { ok: false }>;

async function bolehTulis(konteks: Konteks): Promise<Tolak | null> {
  return anggotaDept(await subjekDari(konteks), 'EKS')
    ? null
    : {
        ok: false,
        kode: 'DILARANG',
        pesan: 'Hanya pengurus Departemen Eksternal yang dapat mengubah data ini.',
      };
}

export async function simpanMitra(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
  id: string | null,
): Promise<Hasil<{ id: string }>> {
  const tolak = await bolehTulis(konteks);
  if (tolak) return tolak;
  const p = SkemaMitra.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const d = p.data;
  let situs: string | null = null;
  if (d.situs) {
    const u = periksaUrl(d.situs);
    if ('alasan' in u)
      return { ok: false, kode: 'VALIDASI_GAGAL', pesan: `Situs perusahaan: ${u.alasan.pesan}` };
    situs = u.url;
  }
  const tanggal = d.status === 'DIKUNJUNGI' ? d.tanggal_kunjungan : null;

  // Nama yang sama dengan variasi penulisan ("PT Telkomsigma" = "Telkomsigma") dianggap duplikat.
  const kunci = kunciDuplikat(d.nama);
  const lain = await tx.$queryRaw<{ id: string; nama: string }[]>`
    SELECT id::text, nama FROM mitra_perusahaan WHERE periode_id = ${konteks.periodeId}::uuid`;
  const kembar = lain.find((m) => m.id !== id && kunciDuplikat(m.nama) === kunci);
  if (kembar)
    return { ok: false, kode: 'DUPLIKAT', pesan: `"${kembar.nama}" sudah ada di daftar.` };

  if (id) {
    if (!z.uuid().safeParse(id).success)
      return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Perusahaan tidak ditemukan.' };
    const n = await tx.$executeRaw`
      UPDATE mitra_perusahaan SET nama = ${d.nama}, lokasi = ${d.lokasi}, bidang = ${d.bidang}, situs = ${situs},
        narahubung = ${d.narahubung}, catatan = ${d.catatan}, status = ${d.status}, tanggal_kunjungan = ${tanggal}::date,
        untuk_comvis = ${d.untuk_comvis}, untuk_sponsor = ${d.untuk_sponsor}
      WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
    return n
      ? { ok: true, nilai: { id } }
      : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Perusahaan tidak ditemukan di periode ini.' };
  }
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO mitra_perusahaan (periode_id, nama, lokasi, bidang, situs, narahubung, catatan, status, tanggal_kunjungan,
                                  untuk_comvis, untuk_sponsor, dibuat_oleh)
    VALUES (${konteks.periodeId}::uuid, ${d.nama}, ${d.lokasi}, ${d.bidang}, ${situs}, ${d.narahubung}, ${d.catatan}, ${d.status},
            ${tanggal}::date, ${d.untuk_comvis}, ${d.untuk_sponsor}, ${konteks.sesi.userId}::uuid)
    RETURNING id::text`;
  return { ok: true, nilai: { id: b!.id } };
}

export async function hapusMitra(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  const tolak = await bolehTulis(konteks);
  if (tolak) return tolak;
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Perusahaan tidak ditemukan.' };
  // Temuan radar (ADR-075) ditandai DITOLAK, tidak dihapus, supaya radar tidak memunculkannya lagi.
  const ditolak = await tx.$executeRaw`
    UPDATE mitra_perusahaan SET asal = 'DITOLAK'
    WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid AND asal = 'KANDIDAT_AI'`;
  const n =
    ditolak ||
    (await tx.$executeRaw`DELETE FROM mitra_perusahaan WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`);
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Perusahaan tidak ditemukan di periode ini.' };
}

/**
 * Tambah bukti kampus. Server membuka tautan dan mencari nama perusahaan DAN nama kampus.
 *   LULUS             → tersimpan, berlaku sebagai bukti.
 *   PERLU_CEK_MANUAL  → tersimpan, ditandai untuk dibuka dan dikonfirmasi pengurus.
 *   DITOLAK           → TIDAK tersimpan; alasannya dikembalikan.
 * `periksa` dapat diganti di tes (tanpa jaringan).
 */
export async function tambahBukti(
  tx: TxKlien,
  konteks: Konteks,
  mitraId: string,
  masukan: unknown,
  hariIni: string,
  periksa: typeof validasiKlaim = validasiKlaim,
): Promise<Hasil<{ id: string; status: Bukti['status']; validasi: HasilValidasi }>> {
  const tolak = await bolehTulis(konteks);
  if (tolak) return tolak;
  if (!z.uuid().safeParse(mitraId).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Perusahaan tidak ditemukan.' };
  const p = SkemaBukti.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const [m] = await tx.$queryRaw<{ nama: string }[]>`
    SELECT nama FROM mitra_perusahaan WHERE id = ${mitraId}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  if (!m)
    return {
      ok: false,
      kode: 'TIDAK_DITEMUKAN',
      pesan: 'Perusahaan tidak ditemukan di periode ini.',
    };

  const v = await periksa(
    { sumber: p.data.tautan, istilahWajib: [m.nama, p.data.kampus] },
    hariIni,
  );
  if (v.putusan === 'DITOLAK' || !v.url) {
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: `Bukti ditolak: ${v.alasan.map((a) => a.pesan).join(' ')} Pastikan halaman itu menyebut ${m.nama} dan ${p.data.kampus}.`,
    };
  }
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO bukti_kampus (mitra_id, jenis, kampus, keterangan, tautan, status, validasi, dibuat_oleh)
    VALUES (${mitraId}::uuid, ${p.data.jenis}, ${p.data.kampus}, ${p.data.keterangan}, ${v.url}, ${v.putusan},
            ${JSON.stringify({ ...v, dicek: new Date().toISOString() })}::jsonb, ${konteks.sesi.userId}::uuid)
    RETURNING id::text`;
  return { ok: true, nilai: { id: b!.id, status: v.putusan, validasi: v } };
}

/** Pengurus sudah membuka tautan bukti yang tidak bisa dicek otomatis dan mengonfirmasinya. */
export async function konfirmasiBukti(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
): Promise<Hasil<null>> {
  const tolak = await bolehTulis(konteks);
  if (tolak) return tolak;
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Bukti tidak ditemukan.' };
  const n = await tx.$executeRaw`
    UPDATE bukti_kampus b SET status = 'TERVERIFIKASI'
    FROM mitra_perusahaan m
    WHERE b.id = ${id}::uuid AND m.id = b.mitra_id AND m.periode_id = ${konteks.periodeId}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Bukti tidak ditemukan.' };
}

export async function hapusBukti(tx: TxKlien, konteks: Konteks, id: string): Promise<Hasil<null>> {
  const tolak = await bolehTulis(konteks);
  if (tolak) return tolak;
  if (!z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Bukti tidak ditemukan.' };
  const n = await tx.$executeRaw`
    DELETE FROM bukti_kampus b USING mitra_perusahaan m
    WHERE b.id = ${id}::uuid AND m.id = b.mitra_id AND m.periode_id = ${konteks.periodeId}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Bukti tidak ditemukan.' };
}

/** Rekomendasi sponsor yang sah: ditandai sponsor DAN punya minimal satu bukti sponsor yang berlaku. */
export const sponsorSah = (m: Mitra) =>
  m.untuk_sponsor &&
  m.bukti.some(
    (b) => b.jenis === 'SPONSOR' && (b.status === 'LULUS' || b.status === 'TERVERIFIKASI'),
  );
