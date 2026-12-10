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
import { bolehTulisNotulensi } from '@/lib/notulensi/service';

import { aksiHost, buatKursor, jedaCekMs, perkiraanPanggilan, statusKuota, uraiKursor } from './aturan';
import type { HasilRapatData } from './notulensi';
import type { BarisTranskrip, RingkasanRapat } from './ringkas';
import {
  buatKodeRapat,
  KADALUARSA_PESERTA_DETIK,
  type KeadaanRapat,
  KOSONG_AKHIRI_MENIT,
  MAKS_DURASI_MENIT,
  MAKS_PESERTA,
  type PeranRapat,
  RETENSI_HARI,
  type PesanRapat,
  type PesertaRapat,
  SkemaAksi,
  SkemaBuatRapat,
  SkemaGabungTamu,
  SkemaTranskrip,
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

/**
 * Cookie tamu → pemanggil. Hanya sah untuk rapat AKTIF; `bolehSelesai` khusus pembacaan keadaan, supaya tamu yang
 * masih membuka halaman tahu rapat sudah berakhir (keadaan peserta KELUAR tidak membuka daftar apa pun).
 */
export async function pemanggilTamu(
  tx: TxKlien,
  kode: string,
  token: string,
  opsi: { bolehSelesai?: boolean } = {},
): Promise<Pemanggil | null> {
  if (!token) return null;
  const bolehSelesai = opsi.bolehSelesai === true;
  const [p] = await tx.$queryRaw<{ id: string; rapat_id: string }[]>`
    SELECT p.id::text, p.rapat_id::text FROM rapat_peserta p JOIN rapat r ON r.id = p.rapat_id
    WHERE r.kode = ${kode} AND (r.status = 'AKTIF' OR ${bolehSelesai}) AND p.tamu_token_hash = ${hashToken(token)}
      AND p.status <> 'DITOLAK'`;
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

const PESAN_CATAT = { true: 'Pencatatan notulensi dimulai.', false: 'Pencatatan notulensi dihentikan.' } as const;

/**
 * Satu aksi peserta/host. Mengembalikan keadaan terbaru (pemanggil tak perlu cek tambahan). Aksi host diperiksa di
 * sini, bukan hanya disembunyikan di UI. Perubahan status memakai `WHERE status = …` supaya dua host yang menekan
 * tombol bersamaan berakhir di satu status yang konsisten.
 */
export async function aksi(
  tx: TxKlien,
  pemanggil: Pemanggil,
  kode: string,
  input: unknown,
  kursor: string | null = null,
): Promise<HasilRapat<KeadaanRapat>> {
  const d = SkemaAksi.safeParse(input);
  if (!d.success) return gagalRapat('VALIDASI_GAGAL', 'Aksi tidak sah.');
  const a = d.data;
  const r = await rapatDariKode(tx, kode);
  if (!r) return gagalRapat('TIDAK_DITEMUKAN', 'Rapat tidak ditemukan.');
  if (r.status === 'SELESAI') return gagalRapat('SELESAI', 'Rapat telah berakhir.');
  const saya = await pesertaPemanggil(tx, pemanggil, r.id);
  if (!saya || (saya.status !== 'MASUK' && a.jenis !== 'keluar')) return gagalRapat('BELUM_MASUK', 'Anda belum masuk rapat ini.');
  if (aksiHost(a.jenis) && saya.peran === 'PESERTA') return gagalRapat('DILARANG', 'Hanya host yang bisa melakukan ini.');
  if ((a.jenis === 'cohost' || a.jenis === 'akhiri') && saya.peran !== 'HOST') {
    return gagalRapat('DILARANG', 'Hanya host utama yang bisa melakukan ini.');
  }

  const rid = r.id;
  let revisi = true;
  switch (a.jenis) {
    case 'chat':
    case 'reaksi':
      await tx.$executeRaw`INSERT INTO rapat_pesan (rapat_id, peserta_id, jenis, isi)
        VALUES (${rid}::uuid, ${saya.id}::uuid, ${a.jenis === 'chat' ? 'CHAT' : 'REAKSI'}, ${a.jenis === 'chat' ? a.teks : a.emoji})`;
      revisi = false;
      break;
    case 'tangan':
      await tx.$executeRaw`UPDATE rapat_peserta SET tangan_pada = CASE WHEN ${a.naik} THEN coalesce(tangan_pada, clock_timestamp()) END
        WHERE id = ${saya.id}::uuid`;
      break;
    case 'perangkat':
      await tx.$executeRaw`UPDATE rapat_peserta SET mic = ${a.mic}, kamera = ${a.kamera}, layar = ${a.layar} WHERE id = ${saya.id}::uuid`;
      break;
    case 'trek': {
      // Sesi SFU hanya diset server (route /sfu → setelSesiSfu). Klien tidak boleh menunjuk sesi lain: itu akan
      // membuka trek/kendali sesi peserta lain atau rapat lain lewat proksi SFU.
      const n = await tx.$executeRaw`UPDATE rapat_peserta SET trek = ${JSON.stringify(a.trek)}::jsonb
        WHERE id = ${saya.id}::uuid AND sesi_sfu = ${a.sesi_sfu}`;
      if (n === 0) return gagalRapat('VALIDASI_GAGAL', 'Sesi media tidak cocok. Muat ulang halaman rapat.');
      break;
    }
    case 'izinkan': {
      const [t] = await tx.$queryRaw<{ status: StatusPeserta }[]>`
        SELECT status FROM rapat_peserta WHERE id = ${a.peserta_id}::uuid AND rapat_id = ${rid}::uuid FOR UPDATE`;
      if (!t) return gagalRapat('TIDAK_DITEMUKAN', 'Peserta tidak ditemukan.');
      if (t.status === 'LOBI' && (await jumlahMasuk(tx, rid)) >= MAKS_PESERTA) {
        return gagalRapat('PENUH', `Rapat sudah penuh (${MAKS_PESERTA} peserta).`);
      }
      await tx.$executeRaw`UPDATE rapat_peserta SET status = 'MASUK', masuk_pada = coalesce(masuk_pada, now()), terakhir_aktif = now()
        WHERE id = ${a.peserta_id}::uuid AND rapat_id = ${rid}::uuid AND status = 'LOBI'`;
      break;
    }
    case 'tolak':
      await tx.$executeRaw`UPDATE rapat_peserta SET status = 'DITOLAK', keluar_pada = now()
        WHERE id = ${a.peserta_id}::uuid AND rapat_id = ${rid}::uuid AND status = 'LOBI'`;
      break;
    case 'bisukan':
      await tx.$executeRaw`UPDATE rapat_peserta SET mic = false, dibisukan_pada = now()
        WHERE id = ${a.peserta_id}::uuid AND rapat_id = ${rid}::uuid AND status = 'MASUK'`;
      break;
    case 'keluarkan':
      await tx.$executeRaw`UPDATE rapat_peserta SET status = 'DITOLAK', keluar_pada = now(), tangan_pada = NULL, layar = false
        WHERE id = ${a.peserta_id}::uuid AND rapat_id = ${rid}::uuid AND peran <> 'HOST'`;
      break;
    case 'cohost':
      await tx.$executeRaw`UPDATE rapat_peserta SET peran = ${a.nilai ? 'COHOST' : 'PESERTA'}
        WHERE id = ${a.peserta_id}::uuid AND rapat_id = ${rid}::uuid AND peran <> 'HOST' AND user_id IS NOT NULL`;
      break;
    case 'voting_buat':
      await tx.$executeRaw`INSERT INTO rapat_voting (rapat_id, pertanyaan, opsi)
        VALUES (${rid}::uuid, ${a.pertanyaan}, ${JSON.stringify(a.opsi)}::jsonb)`;
      break;
    case 'voting_pilih': {
      const [v] = await tx.$queryRaw<{ terbuka: boolean; n: number }[]>`
        SELECT terbuka, jsonb_array_length(opsi) AS n FROM rapat_voting WHERE id = ${a.voting_id}::uuid AND rapat_id = ${rid}::uuid`;
      if (!v) return gagalRapat('TIDAK_DITEMUKAN', 'Voting tidak ditemukan.');
      if (!v.terbuka) return gagalRapat('DILARANG', 'Voting sudah ditutup.');
      if (a.opsi >= v.n) return gagalRapat('VALIDASI_GAGAL', 'Pilihan tidak sah.');
      await tx.$executeRaw`INSERT INTO rapat_suara (voting_id, peserta_id, opsi) VALUES (${a.voting_id}::uuid, ${saya.id}::uuid, ${a.opsi})
        ON CONFLICT (voting_id, peserta_id) DO UPDATE SET opsi = EXCLUDED.opsi`;
      break;
    }
    case 'voting_tutup':
      await tx.$executeRaw`UPDATE rapat_voting SET terbuka = false WHERE id = ${a.voting_id}::uuid AND rapat_id = ${rid}::uuid`;
      break;
    case 'catat':
      await tx.$executeRaw`UPDATE rapat SET catat = ${a.nyala}, pernah_catat = pernah_catat OR ${a.nyala} WHERE id = ${rid}::uuid`;
      await tx.$executeRaw`INSERT INTO rapat_pesan (rapat_id, jenis, isi) VALUES (${rid}::uuid, 'SISTEM', ${PESAN_CATAT[`${a.nyala}`]})`;
      break;
    case 'catat_tak_didukung':
      await tx.$executeRaw`UPDATE rapat_peserta SET catat_didukung = false WHERE id = ${saya.id}::uuid`;
      break;
    case 'keluar':
      await tx.$executeRaw`UPDATE rapat_peserta SET status = 'KELUAR', keluar_pada = now(), tangan_pada = NULL, layar = false
        WHERE id = ${saya.id}::uuid AND status IN ('MASUK', 'LOBI')`;
      break;
    case 'akhiri':
      await akhiriRapat(tx, rid);
      revisi = false;
      break;
  }
  if (revisi) await naikkanRevisi(tx, rid);
  return keadaan(tx, pemanggil, kode, kursor, false);
}

/** Simpan potongan transkrip pemanggil; diabaikan (0) bila pencatatan sedang mati. */
export async function tambahTranskrip(
  tx: TxKlien,
  pemanggil: Pemanggil,
  kode: string,
  input: unknown,
): Promise<HasilRapat<{ disimpan: number }>> {
  const d = SkemaTranskrip.safeParse(input);
  if (!d.success) return gagalRapat('VALIDASI_GAGAL', 'Potongan transkrip tidak sah.');
  const r = await rapatDariKode(tx, kode);
  if (!r) return gagalRapat('TIDAK_DITEMUKAN', 'Rapat tidak ditemukan.');
  const saya = await pesertaPemanggil(tx, pemanggil, r.id);
  if (!saya || saya.status !== 'MASUK') return gagalRapat('BELUM_MASUK', 'Anda belum masuk rapat ini.');
  if (r.status !== 'AKTIF' || !r.catat) return { ok: true, nilai: { disimpan: 0 } };
  const teks = d.data.potongan.map((x) => x.teks);
  const waktu = d.data.potongan.map((x) => x.mulai_pada);
  const n = await tx.$executeRaw`
    INSERT INTO rapat_transkrip (rapat_id, peserta_id, teks, mulai_pada)
    SELECT ${r.id}::uuid, ${saya.id}::uuid, t, w::timestamptz FROM unnest(${teks}::text[], ${waktu}::text[]) AS u(t, w)`;
  return { ok: true, nilai: { disimpan: n } };
}

/** Data SFU pemanggil: sesi medianya sendiri dan sesi peserta MASUK lain di rapat yang sama. */
export async function infoSfu(
  tx: TxKlien,
  pemanggil: Pemanggil,
  kode: string,
): Promise<HasilRapat<{ pesertaId: string; sesiSaya: string | null; sesiSah: string[] }>> {
  const r = await rapatDariKode(tx, kode);
  if (!r) return gagalRapat('TIDAK_DITEMUKAN', 'Rapat tidak ditemukan.');
  if (r.status === 'SELESAI') return gagalRapat('SELESAI', 'Rapat telah berakhir.');
  const saya = await pesertaPemanggil(tx, pemanggil, r.id);
  if (!saya || saya.status !== 'MASUK') return gagalRapat('BELUM_MASUK', 'Anda belum masuk rapat ini.');
  const rows = await tx.$queryRaw<{ id: string; sesi_sfu: string | null }[]>`
    SELECT id::text, sesi_sfu FROM rapat_peserta WHERE rapat_id = ${r.id}::uuid AND status = 'MASUK' AND sesi_sfu IS NOT NULL`;
  return {
    ok: true,
    nilai: {
      pesertaId: saya.id,
      sesiSaya: rows.find((x) => x.id === saya.id)?.sesi_sfu ?? null,
      sesiSah: rows.filter((x) => x.id !== saya.id).map((x) => x.sesi_sfu!),
    },
  };
}

export async function setelSesiSfu(tx: TxKlien, pesertaId: string, sesi: string): Promise<void> {
  await tx.$executeRaw`UPDATE rapat_peserta SET sesi_sfu = ${sesi}, trek = '[]'::jsonb WHERE id = ${pesertaId}::uuid`;
}

export interface RingkasRapat {
  kode: string;
  judul: string;
  status: 'AKTIF' | 'SELESAI';
  mulai_pada: string;
  selesai_pada: string | null;
  pembuat: string;
  jumlah_masuk: number;
  jumlah_hadir: number;
}

/** Rapat periode aktif: yang sedang berlangsung dulu, lalu 30 terakhir. */
export async function daftarRapat(tx: TxKlien, periodeId: string): Promise<RingkasRapat[]> {
  const rows = await tx.$queryRaw<(Omit<RingkasRapat, 'mulai_pada' | 'selesai_pada'> & { mulai_pada: Date; selesai_pada: Date | null })[]>`
    SELECT r.kode, r.judul, r.status, r.mulai_pada, r.selesai_pada, u.nama_lengkap AS pembuat,
      (SELECT count(*)::int FROM rapat_peserta p WHERE p.rapat_id = r.id AND p.status = 'MASUK') AS jumlah_masuk,
      (SELECT count(*)::int FROM rapat_peserta p WHERE p.rapat_id = r.id AND p.masuk_pada IS NOT NULL) AS jumlah_hadir
    FROM rapat r JOIN app_user u ON u.id = r.dibuat_oleh
    WHERE r.periode_id = ${periodeId}::uuid
    ORDER BY (r.status = 'AKTIF') DESC, r.mulai_pada DESC
    LIMIT 30`;
  return rows.map((r) => ({ ...r, mulai_pada: r.mulai_pada.toISOString(), selesai_pada: r.selesai_pada?.toISOString() ?? null }));
}

// ---------------------------------------------------------------------------
// Hasil rapat, ringkasan, pembersihan (ADR-084)
// ---------------------------------------------------------------------------

/**
 * Hasil rapat untuk halaman hasil & draf notulensi. Boleh dilihat host/co-host, pengurus yang pernah masuk, atau
 * pengurus yang boleh menulis notulensi untuk tujuan rapat itu.
 */
export async function hasilRapat(tx: TxKlien, konteks: Konteks, kode: string): Promise<HasilRapat<HasilRapatData>> {
  const [r] = await tx.$queryRaw<
    {
      id: string;
      kode: string;
      judul: string;
      status: 'AKTIF' | 'SELESAI';
      mulai_pada: Date;
      selesai_pada: Date | null;
      departemen_id: string | null;
      pernah_catat: boolean;
      dibuat_oleh: string;
    }[]
  >`
    SELECT id::text, kode, judul, status, mulai_pada, selesai_pada, departemen_id::text, pernah_catat, dibuat_oleh::text
    FROM rapat WHERE kode = ${kode}`;
  if (!r) return gagalRapat('TIDAK_DITEMUKAN', 'Rapat tidak ditemukan.');
  const [saya] = await tx.$queryRaw<{ peran: PeranRapat; masuk_pada: Date | null }[]>`
    SELECT peran, masuk_pada FROM rapat_peserta WHERE rapat_id = ${r.id}::uuid AND user_id = ${konteks.sesi.userId}::uuid`;
  const boleh =
    r.dibuat_oleh === konteks.sesi.userId ||
    (saya !== undefined && (saya.peran !== 'PESERTA' || saya.masuk_pada !== null)) ||
    (await bolehTulisNotulensi(tx, konteks, r.departemen_id));
  if (!boleh) return gagalRapat('DILARANG', 'Anda tidak hadir di rapat ini.');

  const hadir = await tx.$queryRaw<{ user_id: string | null; nama: string; detik_hadir: number; catat_didukung: boolean }[]>`
    SELECT p.user_id::text, coalesce(u.nama_lengkap, p.nama) AS nama, p.detik_hadir, p.catat_didukung
    FROM rapat_peserta p LEFT JOIN app_user u ON u.id = p.user_id
    WHERE p.rapat_id = ${r.id}::uuid AND p.masuk_pada IS NOT NULL
    ORDER BY p.masuk_pada`;
  const transkrip = await tx.$queryRaw<{ nama: string | null; teks: string; mulai_pada: Date }[]>`
    SELECT p.nama, t.teks, t.mulai_pada
    FROM rapat_transkrip t LEFT JOIN rapat_peserta p ON p.id = t.peserta_id
    WHERE t.rapat_id = ${r.id}::uuid ORDER BY t.mulai_pada, t.id LIMIT 5000`;
  const chat = await tx.$queryRaw<{ nama: string | null; isi: string; dibuat_pada: Date }[]>`
    SELECT p.nama, m.isi, m.dibuat_pada
    FROM rapat_pesan m LEFT JOIN rapat_peserta p ON p.id = m.peserta_id
    WHERE m.rapat_id = ${r.id}::uuid AND m.jenis = 'CHAT' ORDER BY m.id LIMIT 2000`;
  const voting = await tx.$queryRaw<{ pertanyaan: string; opsi: string[]; suara: number[] }[]>`
    SELECT v.pertanyaan, v.opsi, coalesce(array_agg(s.opsi) FILTER (WHERE s.opsi IS NOT NULL), '{}') AS suara
    FROM rapat_voting v LEFT JOIN rapat_suara s ON s.voting_id = v.id
    WHERE v.rapat_id = ${r.id}::uuid GROUP BY v.id ORDER BY v.dibuat_pada`;
  const [h] = await tx.$queryRaw<{ ringkasan: string; keputusan: string[]; action_items: RingkasanRapat['action_items'] }[]>`
    SELECT ringkasan, keputusan, action_items FROM rapat_hasil WHERE rapat_id = ${r.id}::uuid`;

  return {
    ok: true,
    nilai: {
      rapat: {
        kode: r.kode,
        judul: r.judul,
        status: r.status,
        mulai_pada: r.mulai_pada.toISOString(),
        selesai_pada: r.selesai_pada?.toISOString() ?? null,
        departemen_id: r.departemen_id,
        pernah_catat: r.pernah_catat,
      },
      kehadiran: hadir.flatMap((p) => (p.user_id ? [{ user_id: p.user_id, nama: p.nama, detik_hadir: p.detik_hadir }] : [])),
      tamu: hadir.filter((p) => !p.user_id).map((p) => p.nama),
      transkrip: transkrip.map((t) => ({ nama: t.nama ?? 'Peserta', teks: t.teks, waktu: t.mulai_pada.toISOString() })),
      chat: chat.map((m) => ({ nama: m.nama ?? 'Peserta', isi: m.isi, dibuat_pada: m.dibuat_pada.toISOString() })),
      voting: voting.map((v) => {
        const jumlah = v.opsi.map(() => 0);
        for (const o of v.suara) if (o >= 0 && o < jumlah.length) jumlah[o]! += 1;
        return { pertanyaan: v.pertanyaan, opsi: v.opsi, jumlah };
      }),
      ringkasan: h ? { ringkasan: h.ringkasan, keputusan: h.keputusan, action_items: h.action_items } : null,
      tak_tercatat: r.pernah_catat ? hadir.filter((p) => !p.catat_didukung).map((p) => p.nama) : [],
    },
  };
}

/** Transkrip rapat untuk dirangkum (tanpa pemeriksaan akses — pemanggil sudah memeriksa). */
export async function transkripRapat(
  tx: TxKlien,
  kode: string,
): Promise<{ id: string; judul: string; mulai_pada: Date; pernah_catat: boolean; baris: BarisTranskrip[] } | null> {
  const [r] = await tx.$queryRaw<{ id: string; judul: string; mulai_pada: Date; pernah_catat: boolean }[]>`
    SELECT id::text, judul, mulai_pada, pernah_catat FROM rapat WHERE kode = ${kode}`;
  if (!r) return null;
  const rows = await tx.$queryRaw<{ nama: string | null; teks: string; mulai_pada: Date }[]>`
    SELECT p.nama, t.teks, t.mulai_pada FROM rapat_transkrip t LEFT JOIN rapat_peserta p ON p.id = t.peserta_id
    WHERE t.rapat_id = ${r.id}::uuid ORDER BY t.mulai_pada, t.id LIMIT 5000`;
  return { ...r, baris: rows.map((t) => ({ nama: t.nama ?? 'Peserta', teks: t.teks, waktu: t.mulai_pada.toISOString() })) };
}

export async function simpanRingkasan(tx: TxKlien, kode: string, ringkasan: RingkasanRapat, penyedia: string): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO rapat_hasil (rapat_id, ringkasan, keputusan, action_items, penyedia)
    SELECT id, ${ringkasan.ringkasan}, ${JSON.stringify(ringkasan.keputusan)}::jsonb, ${JSON.stringify(ringkasan.action_items)}::jsonb, ${penyedia}
    FROM rapat WHERE kode = ${kode}
    ON CONFLICT (rapat_id) DO UPDATE SET ringkasan = EXCLUDED.ringkasan, keputusan = EXCLUDED.keputusan,
      action_items = EXCLUDED.action_items, penyedia = EXCLUDED.penyedia, dibuat_pada = now()`;
}

/** Hapus transkrip & pesan rapat yang selesai lebih dari 30 hari lalu (ringkasan & kehadiran tetap). */
export async function bersihkanRapatLama(tx: TxKlien): Promise<number> {
  const t = await tx.$executeRaw`
    DELETE FROM rapat_transkrip WHERE rapat_id IN (
      SELECT id FROM rapat WHERE status = 'SELESAI' AND selesai_pada < now() - make_interval(days => ${RETENSI_HARI}))`;
  const m = await tx.$executeRaw`
    DELETE FROM rapat_pesan WHERE rapat_id IN (
      SELECT id FROM rapat WHERE status = 'SELESAI' AND selesai_pada < now() - make_interval(days => ${RETENSI_HARI}))`;
  return t + m;
}
