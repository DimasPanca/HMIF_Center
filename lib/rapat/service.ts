/**
 * service — Rapat Daring (ADR-084). SERVER-ONLY.
 *
 * Sinyal rapat disimpan di Neon: peramban memanggil `keadaan` setiap beberapa detik dan menerima perubahan
 * sejak kursornya (revisi daftar peserta/voting + id pesan terakhir). Media tidak lewat sini (Cloudflare SFU).
 * Semua fungsi menerima klien transaksi; route membungkusnya dengan withAuditContext/withServiceContext.
 */
import { createHash, randomBytes } from 'node:crypto';

import type { Konteks } from '@/lib/auth/guard';
import type { TxKlien } from '@/lib/db/with-audit-context';

import { buatKursor, jedaCekMs, perkiraanPanggilan, statusKuota, uraiKursor } from './aturan';
import {
  buatKodeRapat,
  KADALUARSA_PESERTA_DETIK,
  type KeadaanRapat,
  KOSONG_AKHIRI_MENIT,
  MAKS_DURASI_MENIT,
  MAKS_PESERTA,
  type PeranRapat,
  type PesanRapat,
  type PesertaRapat,
  SkemaBuatRapat,
  SkemaGabungTamu,
  type StatusPeserta,
  type TrekPeserta,
  type VotingRapat,
} from './skema';

if (typeof window !== 'undefined') throw new Error('lib/rapat/service.ts adalah modul server-only.');

export type Pemanggil = { jenis: 'PENGURUS'; konteks: Konteks } | { jenis: 'TAMU'; pesertaId: string; rapatId: string };

export type KodeGagalRapat =
  | 'TIDAK_DITEMUKAN'
  | 'DILARANG'
  | 'PENUH'
  | 'SELESAI'
  | 'VALIDASI_GAGAL'
  | 'KUOTA_HABIS'
  | 'BELUM_MASUK';

export type HasilRapat<T> = { ok: true; nilai: T } | { ok: false; kode: KodeGagalRapat; pesan: string };

export const gagalRapat = (kode: KodeGagalRapat, pesan: string): { ok: false; kode: KodeGagalRapat; pesan: string } => ({
  ok: false,
  kode,
  pesan,
});

const JEDA_DASAR_MS = 2500;
const PESAN_PER_AMBIL = 200;

export interface BarisRapat {
  id: string;
  kode: string;
  judul: string;
  status: 'AKTIF' | 'SELESAI';
  catat: boolean;
  jeda_ms: number;
  mulai_pada: Date;
  dibuat_oleh: string;
  periode_id: string;
  departemen_id: string | null;
}

export interface BarisPeserta {
  id: string;
  user_id: string | null;
  nama: string;
  peran: PeranRapat;
  status: StatusPeserta;
  masuk_pada: Date | null;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function rapatDariKode(tx: TxKlien, kode: string): Promise<BarisRapat | null> {
  const [r] = await tx.$queryRaw<BarisRapat[]>`
    SELECT id::text, kode, judul, status, catat, jeda_ms, mulai_pada, dibuat_oleh::text, periode_id::text,
      departemen_id::text
    FROM rapat WHERE kode = ${kode}`;
  return r ?? null;
}

export async function naikkanRevisi(tx: TxKlien, rapatId: string): Promise<void> {
  await tx.$executeRaw`UPDATE rapat_sinyal SET revisi = revisi + 1 WHERE rapat_id = ${rapatId}::uuid`;
}

async function jumlahMasuk(tx: TxKlien, rapatId: string): Promise<number> {
  const [r] = await tx.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM rapat_peserta WHERE rapat_id = ${rapatId}::uuid AND status = 'MASUK'`;
  return r?.n ?? 0;
}

export async function pemakaianBulanIni(tx: TxKlien): Promise<number> {
  const [r] = await tx.$queryRaw<{ n: number }[]>`
    SELECT coalesce(sum(perkiraan_panggilan), 0)::int AS n FROM rapat
    WHERE date_trunc('month', mulai_pada AT TIME ZONE 'Asia/Jakarta') = date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')`;
  return r?.n ?? 0;
}

/** Pengurus yang memanggil = punya peran di periode aktif. */
const berperan = (k: Konteks) => Boolean(k.periodeId) && k.roles.length > 0;

export async function buatRapat(tx: TxKlien, konteks: Konteks, input: unknown): Promise<HasilRapat<{ kode: string }>> {
  const d = SkemaBuatRapat.safeParse(input);
  if (!d.success) return gagalRapat('VALIDASI_GAGAL', 'Judul rapat wajib diisi (maks. 120 karakter).');
  if (!berperan(konteks)) return gagalRapat('DILARANG', 'Hanya pengurus periode aktif yang bisa membuat rapat.');
  const kuota = statusKuota(await pemakaianBulanIni(tx));
  if (kuota === 'TOLAK') return gagalRapat('KUOTA_HABIS', 'Kuota rapat daring bulan ini habis. Coba lagi bulan depan.');
  const jeda = jedaCekMs({ jumlahPeserta: 0, tersembunyi: false, hemat: kuota === 'HEMAT' });

  for (let coba = 0; coba < 5; coba++) {
    const kode = buatKodeRapat();
    const [r] = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO rapat (kode, periode_id, departemen_id, judul, dibuat_oleh, jeda_ms)
      VALUES (${kode}, ${konteks.periodeId}::uuid, ${d.data.departemen_id ?? null}::uuid, ${d.data.judul},
        ${konteks.sesi.userId}::uuid, ${jeda})
      ON CONFLICT (kode) DO NOTHING
      RETURNING id::text`;
    if (r) {
      await tx.$executeRaw`INSERT INTO rapat_sinyal (rapat_id) VALUES (${r.id}::uuid)`;
      return { ok: true, nilai: { kode } };
    }
  }
  throw new Error('Gagal membuat kode rapat unik.');
}

export async function masukPengurus(
  tx: TxKlien,
  konteks: Konteks,
  kode: string,
): Promise<HasilRapat<{ peserta_id: string; status: StatusPeserta }>> {
  const r = await rapatDariKode(tx, kode);
  if (!r) return gagalRapat('TIDAK_DITEMUKAN', 'Rapat tidak ditemukan.');
  if (r.status === 'SELESAI') return gagalRapat('SELESAI', 'Rapat telah berakhir.');
  const userId = konteks.sesi.userId;
  const [lama] = await tx.$queryRaw<BarisPeserta[]>`
    SELECT id::text, user_id::text, nama, peran, status, masuk_pada FROM rapat_peserta
    WHERE rapat_id = ${r.id}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
  if (lama?.status === 'DITOLAK') return gagalRapat('DILARANG', 'Host tidak mengizinkan Anda masuk rapat ini.');

  const peran: PeranRapat = r.dibuat_oleh === userId ? 'HOST' : (lama?.peran ?? 'PESERTA');
  const langsung = peran !== 'PESERTA' || berperan(konteks) || lama?.status === 'MASUK' || Boolean(lama?.masuk_pada);
  const status: StatusPeserta = langsung ? 'MASUK' : 'LOBI';
  if (status === 'MASUK' && lama?.status !== 'MASUK' && (await jumlahMasuk(tx, r.id)) >= MAKS_PESERTA) {
    return gagalRapat('PENUH', `Rapat sudah penuh (${MAKS_PESERTA} peserta).`);
  }

  const [p] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO rapat_peserta (rapat_id, user_id, nama, peran, status, masuk_pada, terakhir_aktif)
    VALUES (${r.id}::uuid, ${userId}::uuid, ${konteks.sesi.namaLengkap}, ${peran}, ${status},
      ${status === 'MASUK' ? new Date() : null}, now())
    ON CONFLICT (rapat_id, user_id) DO UPDATE SET
      peran = EXCLUDED.peran, status = EXCLUDED.status, keluar_pada = NULL, terakhir_aktif = now(),
      masuk_pada = coalesce(rapat_peserta.masuk_pada, EXCLUDED.masuk_pada)
    RETURNING id::text`;
  await naikkanRevisi(tx, r.id);
  return { ok: true, nilai: { peserta_id: p!.id, status } };
}

export async function gabungTamu(
  tx: TxKlien,
  kode: string,
  input: unknown,
): Promise<HasilRapat<{ peserta_id: string; token: string }>> {
  const d = SkemaGabungTamu.safeParse(input);
  if (!d.success) return gagalRapat('VALIDASI_GAGAL', 'Isi nama Anda (2–60 karakter).');
  const r = await rapatDariKode(tx, kode);
  if (!r) return gagalRapat('TIDAK_DITEMUKAN', 'Rapat tidak ditemukan.');
  if (r.status === 'SELESAI') return gagalRapat('SELESAI', 'Rapat telah berakhir.');
  const token = randomBytes(32).toString('base64url');
  const [p] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO rapat_peserta (rapat_id, nama, status, tamu_token_hash)
    VALUES (${r.id}::uuid, ${d.data.nama}, 'LOBI', ${hashToken(token)})
    RETURNING id::text`;
  await naikkanRevisi(tx, r.id);
  return { ok: true, nilai: { peserta_id: p!.id, token } };
}

export async function pemanggilTamu(tx: TxKlien, kode: string, token: string): Promise<Pemanggil | null> {
  if (!token) return null;
  const [p] = await tx.$queryRaw<{ id: string; rapat_id: string }[]>`
    SELECT p.id::text, p.rapat_id::text FROM rapat_peserta p JOIN rapat r ON r.id = p.rapat_id
    WHERE r.kode = ${kode} AND r.status = 'AKTIF' AND p.tamu_token_hash = ${hashToken(token)} AND p.status <> 'DITOLAK'`;
  return p ? { jenis: 'TAMU', pesertaId: p.id, rapatId: p.rapat_id } : null;
}

/** Tamu yang sempat keluar (koneksi putus) kembali: langsung masuk bila pernah diizinkan, selain itu ke lobi. */
export async function kembaliTamu(tx: TxKlien, pesertaId: string): Promise<HasilRapat<{ status: StatusPeserta }>> {
  const [p] = await tx.$queryRaw<{ rapat_id: string; status: StatusPeserta; masuk_pada: Date | null }[]>`
    SELECT rapat_id::text, status, masuk_pada FROM rapat_peserta WHERE id = ${pesertaId}::uuid FOR UPDATE`;
  if (!p) return gagalRapat('TIDAK_DITEMUKAN', 'Peserta tidak ditemukan.');
  if (p.status !== 'KELUAR') return { ok: true, nilai: { status: p.status } };
  const status: StatusPeserta = p.masuk_pada ? 'MASUK' : 'LOBI';
  if (status === 'MASUK' && (await jumlahMasuk(tx, p.rapat_id)) >= MAKS_PESERTA) {
    return gagalRapat('PENUH', `Rapat sudah penuh (${MAKS_PESERTA} peserta).`);
  }
  await tx.$executeRaw`UPDATE rapat_peserta SET status = ${status}, keluar_pada = NULL, terakhir_aktif = now()
    WHERE id = ${pesertaId}::uuid`;
  await naikkanRevisi(tx, p.rapat_id);
  return { ok: true, nilai: { status } };
}

export async function pesertaPemanggil(tx: TxKlien, pemanggil: Pemanggil, rapatId: string): Promise<BarisPeserta | null> {
  const [p] =
    pemanggil.jenis === 'TAMU'
      ? await tx.$queryRaw<BarisPeserta[]>`
          SELECT id::text, user_id::text, nama, peran, status, masuk_pada FROM rapat_peserta
          WHERE id = ${pemanggil.pesertaId}::uuid AND rapat_id = ${rapatId}::uuid`
      : await tx.$queryRaw<BarisPeserta[]>`
          SELECT id::text, user_id::text, nama, peran, status, masuk_pada FROM rapat_peserta
          WHERE user_id = ${pemanggil.konteks.sesi.userId}::uuid AND rapat_id = ${rapatId}::uuid`;
  return p ?? null;
}

interface BarisPesertaLengkap extends Omit<PesertaRapat, 'tangan_pada' | 'dibisukan_pada'> {
  tangan_pada: Date | null;
  dibisukan_pada: Date | null;
}

async function daftarPeserta(tx: TxKlien, rapatId: string, termasukLobi: boolean): Promise<PesertaRapat[]> {
  const rows = await tx.$queryRaw<BarisPesertaLengkap[]>`
    SELECT id::text, nama, peran, (user_id IS NULL) AS tamu, status, mic, kamera, layar, tangan_pada, sesi_sfu, trek,
      dibisukan_pada, catat_didukung
    FROM rapat_peserta
    WHERE rapat_id = ${rapatId}::uuid
      AND (status = 'MASUK' OR (${termasukLobi} AND status = 'LOBI'))
    ORDER BY (peran = 'HOST') DESC, masuk_pada NULLS LAST, nama`;
  return rows.map((p) => ({
    ...p,
    trek: (p.trek ?? []) as TrekPeserta[],
    tangan_pada: p.tangan_pada?.toISOString() ?? null,
    dibisukan_pada: p.dibisukan_pada?.toISOString() ?? null,
  }));
}

async function daftarPesan(tx: TxKlien, rapatId: string, sejak: number): Promise<PesanRapat[]> {
  const rows = await tx.$queryRaw<(Omit<PesanRapat, 'dibuat_pada'> & { dibuat_pada: Date })[]>`
    SELECT m.id::float8 AS id, m.peserta_id::text, coalesce(p.nama, 'Sistem') AS nama, m.jenis, m.isi, m.dibuat_pada
    FROM rapat_pesan m LEFT JOIN rapat_peserta p ON p.id = m.peserta_id
    WHERE m.rapat_id = ${rapatId}::uuid AND m.id > ${sejak}
    ORDER BY m.id DESC LIMIT ${PESAN_PER_AMBIL}`;
  return rows.reverse().map((m) => ({ ...m, id: Number(m.id), dibuat_pada: m.dibuat_pada.toISOString() }));
}

async function daftarVoting(tx: TxKlien, rapatId: string, pesertaId: string): Promise<VotingRapat[]> {
  const rows = await tx.$queryRaw<{ id: string; pertanyaan: string; opsi: string[]; terbuka: boolean; suara: number[]; saya: number | null }[]>`
    SELECT v.id::text, v.pertanyaan, v.opsi, v.terbuka,
      coalesce(array_agg(s.opsi) FILTER (WHERE s.opsi IS NOT NULL), '{}') AS suara,
      max(s.opsi) FILTER (WHERE s.peserta_id = ${pesertaId}::uuid) AS saya
    FROM rapat_voting v LEFT JOIN rapat_suara s ON s.voting_id = v.id
    WHERE v.rapat_id = ${rapatId}::uuid
    GROUP BY v.id ORDER BY v.dibuat_pada`;
  return rows.map((v) => {
    const jumlah = v.opsi.map(() => 0);
    for (const o of v.suara) if (o >= 0 && o < jumlah.length) jumlah[o]! += 1;
    return { id: v.id, pertanyaan: v.pertanyaan, opsi: v.opsi, terbuka: v.terbuka, jumlah, pilihan_saya: v.saya };
  });
}

export async function keadaan(
  tx: TxKlien,
  pemanggil: Pemanggil,
  kode: string,
  kursor: string | null,
  tersembunyi: boolean,
): Promise<HasilRapat<KeadaanRapat>> {
  const r = await rapatDariKode(tx, kode);
  if (!r) return gagalRapat('TIDAK_DITEMUKAN', 'Rapat tidak ditemukan.');
  const saya = await pesertaPemanggil(tx, pemanggil, r.id);
  if (!saya) return gagalRapat('BELUM_MASUK', 'Anda belum bergabung ke rapat ini.');

  let status = r.status;
  if (status === 'AKTIF' && Date.now() - r.mulai_pada.getTime() > MAKS_DURASI_MENIT * 60_000) {
    await akhiriRapat(tx, r.id);
    status = 'SELESAI';
  }
  if (status === 'AKTIF' && (saya.status === 'MASUK' || saya.status === 'LOBI')) {
    await tx.$executeRaw`
      UPDATE rapat_peserta SET
        detik_hadir = detik_hadir + CASE WHEN status = 'MASUK'
          THEN least(30, greatest(0, extract(epoch FROM now() - terakhir_aktif)))::int ELSE 0 END,
        terakhir_aktif = now()
      WHERE id = ${saya.id}::uuid`;
    const basi = await tx.$executeRaw`
      UPDATE rapat_peserta SET status = 'KELUAR', keluar_pada = now(), tangan_pada = NULL, layar = false
      WHERE rapat_id = ${r.id}::uuid AND status IN ('MASUK', 'LOBI') AND id <> ${saya.id}::uuid
        AND terakhir_aktif < now() - make_interval(secs => ${KADALUARSA_PESERTA_DETIK})`;
    if (basi > 0) await naikkanRevisi(tx, r.id);
  }

  const [sinyal] = await tx.$queryRaw<{ revisi: number }[]>`
    SELECT revisi::float8 AS revisi FROM rapat_sinyal WHERE rapat_id = ${r.id}::uuid`;
  const revisi = Number(sinyal?.revisi ?? 0);
  const k = uraiKursor(kursor);
  const hemat = r.jeda_ms > JEDA_DASAR_MS;
  const n = await jumlahMasuk(tx, r.id);
  const dasar = {
    rapat: {
      kode: r.kode,
      judul: r.judul,
      status,
      mulai_pada: r.mulai_pada.toISOString(),
      catat: status === 'AKTIF' && r.catat,
      jeda_ms: jedaCekMs({ jumlahPeserta: n, tersembunyi, hemat }),
      hemat,
    },
    saya: { id: saya.id, peran: saya.peran, status: saya.status },
  };
  if (saya.status !== 'MASUK') {
    return { ok: true, nilai: { ...dasar, peserta: null, pesan: [], voting: null, kursor: buatKursor(k.revisi, k.pesan) } };
  }

  const berubah = revisi > k.revisi;
  const host = saya.peran !== 'PESERTA';
  const peserta = berubah ? await daftarPeserta(tx, r.id, host) : null;
  const pesan = await daftarPesan(tx, r.id, k.pesan);
  const voting = berubah ? await daftarVoting(tx, r.id, saya.id) : null;
  const pesanTerakhir = pesan.length ? pesan[pesan.length - 1]!.id : k.pesan;
  return { ok: true, nilai: { ...dasar, peserta, pesan, voting, kursor: buatKursor(revisi, pesanTerakhir) } };
}

export async function akhiriRapat(tx: TxKlien, rapatId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE rapat_peserta SET
      status = CASE WHEN status IN ('MASUK', 'LOBI') THEN 'KELUAR' ELSE status END,
      keluar_pada = coalesce(keluar_pada, now()), tangan_pada = NULL, layar = false
    WHERE rapat_id = ${rapatId}::uuid`;
  const [j] = await tx.$queryRaw<{ detik: number; jeda_ms: number }[]>`
    SELECT coalesce(sum(p.detik_hadir), 0)::int AS detik, r.jeda_ms
    FROM rapat r LEFT JOIN rapat_peserta p ON p.rapat_id = r.id
    WHERE r.id = ${rapatId}::uuid GROUP BY r.jeda_ms`;
  const perkiraan = j ? perkiraanPanggilan(j.detik, j.jeda_ms) : 0;
  await tx.$executeRaw`
    UPDATE rapat SET status = 'SELESAI', selesai_pada = now(), catat = false, perkiraan_panggilan = ${perkiraan}
    WHERE id = ${rapatId}::uuid AND status = 'AKTIF'`;
  await naikkanRevisi(tx, rapatId);
}

/** Akhiri rapat yang melewati 4 jam, atau tanpa peserta aktif selama 10 menit. Mengembalikan jumlahnya. */
export async function akhiriRapatBasi(tx: TxKlien): Promise<number> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT r.id::text FROM rapat r
    WHERE r.status = 'AKTIF' AND (
      r.mulai_pada < now() - make_interval(mins => ${MAKS_DURASI_MENIT})
      OR (r.mulai_pada < now() - make_interval(mins => ${KOSONG_AKHIRI_MENIT}) AND NOT EXISTS (
        SELECT 1 FROM rapat_peserta p WHERE p.rapat_id = r.id AND p.status IN ('MASUK', 'LOBI')
          AND p.terakhir_aktif > now() - make_interval(mins => ${KOSONG_AKHIRI_MENIT})
      ))
    )`;
  for (const r of rows) await akhiriRapat(tx, r.id);
  return rows.length;
}
