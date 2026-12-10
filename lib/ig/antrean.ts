/**
 * Antrean persisten postingan Instagram (ADR-085, spec §5.2–5.4). SERVER-ONLY. Semua SQL antrean ada di sini.
 *
 * - Kunci jalan di `ig_status.berjalan_sejak` (UPDATE bersyarat; basi setelah 10 menit) mencegah cron dan
 *   tombol berjalan bersamaan.
 * - Klaim satu postingan dengan `FOR UPDATE SKIP LOCKED`; setiap postingan selesai di pernyataannya sendiri
 *   (checkpoint per postingan). Klaim yang ditinggal fungsi terpotong (> 10 menit) kembali ke ANTRE.
 * - Caption & URL media dikosongkan begitu selesai; baris lama dihapus setelah 90 hari (kepatuhan Meta §8).
 */
import { db } from '@/lib/db/client';
import { withServiceContext } from '@/lib/db/with-audit-context';

import { kunciCaption } from './dedup';
import type { JenisMedia, PakaiMeta, PosGraph, StatusToken } from './graph';

if (typeof window !== 'undefined') throw new Error('lib/ig/antrean.ts adalah modul server-only.');

export const HASIL_POS = ['LOMBA_BARU', 'DIPERBARUI', 'PERPANJANG', 'REPOST', 'BUKAN_LOMBA', 'TENGGAT_LEWAT', 'DUPLIKAT'] as const;
export type HasilPos = (typeof HASIL_POS)[number];
export const MAKS_PERCOBAAN = 3;
export const UMUR_MAKS_HARI = 45;

export interface AkunSumber {
  username: string;
  kursorBaru: Date | null;
  pertamaSelesai: boolean;
}

export interface PosAntre {
  kode: string;
  mediaId: string;
  akun: string;
  permalink: string;
  waktu: string;
  caption: string;
  jenis: JenisMedia;
  gambar: string[];
  hashCaption: string;
  percobaan: number;
}

export interface StatusIg {
  berjalanSejak: Date | null;
  jalanTerakhir: unknown;
  ambilTerakhirOk: Date | null;
  jedaSampai: Date | null;
  pakaiMeta: PakaiMeta | null;
  token: {
    sah: boolean | null;
    abadi: boolean | null;
    berlakuSampai: Date | null;
    aksesDataSampai: Date | null;
    diperiksaPada: Date | null;
    galat: string | null;
  };
}

// ---------------------------------------------------------------------------
// Kunci & status
// ---------------------------------------------------------------------------

export async function ambilKunci(): Promise<boolean> {
  const n = await db.$executeRaw`
    UPDATE ig_status SET berjalan_sejak = now(), updated_at = now()
    WHERE id = 1 AND (berjalan_sejak IS NULL OR berjalan_sejak < now() - interval '10 minutes')`;
  return n === 1;
}

export async function lepasKunci(ringkas: unknown, ambilOk: boolean): Promise<void> {
  await db.$executeRaw`
    UPDATE ig_status SET berjalan_sejak = NULL, jalan_terakhir = ${JSON.stringify(ringkas)}::jsonb,
      ambil_terakhir_ok = CASE WHEN ${ambilOk} THEN now() ELSE ambil_terakhir_ok END, updated_at = now()
    WHERE id = 1`;
}

/** Lepas kunci tanpa mengubah ringkasan jalan terakhir (tombol yang batal setelah memegang kunci). */
export async function lepasKunciSaja(): Promise<void> {
  await db.$executeRaw`UPDATE ig_status SET berjalan_sejak = NULL, updated_at = now() WHERE id = 1`;
}

export async function bacaStatus(): Promise<StatusIg> {
  const [s] = await db.$queryRaw<
    {
      berjalan_sejak: Date | null;
      jalan_terakhir: unknown;
      ambil_terakhir_ok: Date | null;
      jeda_sampai: Date | null;
      pakai_meta: PakaiMeta | null;
      token_sah: boolean | null;
      token_abadi: boolean | null;
      token_berlaku_sampai: Date | null;
      token_akses_data_sampai: Date | null;
      token_diperiksa_pada: Date | null;
      token_galat: string | null;
    }[]
  >`SELECT berjalan_sejak, jalan_terakhir, ambil_terakhir_ok, jeda_sampai, pakai_meta, token_sah, token_abadi,
           token_berlaku_sampai, token_akses_data_sampai, token_diperiksa_pada, token_galat
    FROM ig_status WHERE id = 1`;
  if (!s) throw new Error('ig_status belum diisi (migrasi 069).');
  return {
    berjalanSejak: s.berjalan_sejak,
    jalanTerakhir: s.jalan_terakhir,
    ambilTerakhirOk: s.ambil_terakhir_ok,
    jedaSampai: s.jeda_sampai,
    pakaiMeta: s.pakai_meta,
    token: {
      sah: s.token_sah,
      abadi: s.token_abadi,
      berlakuSampai: s.token_berlaku_sampai,
      aksesDataSampai: s.token_akses_data_sampai,
      diperiksaPada: s.token_diperiksa_pada,
      galat: s.token_galat,
    },
  };
}

export async function simpanStatusToken(t: StatusToken): Promise<void> {
  await db.$executeRaw`
    UPDATE ig_status SET token_sah = ${t.sah}, token_abadi = ${t.abadi}, token_berlaku_sampai = ${t.berlakuSampai},
      token_akses_data_sampai = ${t.aksesDataSampai}, token_galat = ${t.galat}, token_diperiksa_pada = now(), updated_at = now()
    WHERE id = 1`;
}

/** Token ditolak Meta saat dipakai (galat 190) di antara pemeriksaan harian. */
export async function tandaiTokenRusak(galat: string): Promise<void> {
  // diperiksa_pada dikosongkan: jalan berikutnya memeriksa ulang (mis. setelah Admin mengganti token).
  await db.$executeRaw`UPDATE ig_status SET token_sah = false, token_galat = ${galat}, token_diperiksa_pada = NULL, updated_at = now() WHERE id = 1`;
}

export async function simpanPakaiMeta(p: PakaiMeta): Promise<void> {
  await db.$executeRaw`UPDATE ig_status SET pakai_meta = ${JSON.stringify(p)}::jsonb, updated_at = now() WHERE id = 1`;
}

export async function setJeda(sampai: Date): Promise<void> {
  await db.$executeRaw`UPDATE ig_status SET jeda_sampai = ${sampai}, updated_at = now() WHERE id = 1`;
}

export async function catatPemakaian(
  tanggal: string,
  d: Partial<{ meta: number; gagalMeta: number; ai: number; visi: number; gagalAi: number }>,
): Promise<void> {
  const [m, gm, ai, v, ga] = [d.meta ?? 0, d.gagalMeta ?? 0, d.ai ?? 0, d.visi ?? 0, d.gagalAi ?? 0];
  if (!m && !gm && !ai && !v && !ga) return;
  await db.$executeRaw`
    INSERT INTO ig_pemakaian_harian (tanggal, panggilan_meta, gagal_meta, panggilan_ai, visi, gagal_ai)
    VALUES (${tanggal}::date, ${m}, ${gm}, ${ai}, ${v}, ${ga})
    ON CONFLICT (tanggal) DO UPDATE SET
      panggilan_meta = ig_pemakaian_harian.panggilan_meta + EXCLUDED.panggilan_meta,
      gagal_meta = ig_pemakaian_harian.gagal_meta + EXCLUDED.gagal_meta,
      panggilan_ai = ig_pemakaian_harian.panggilan_ai + EXCLUDED.panggilan_ai,
      visi = ig_pemakaian_harian.visi + EXCLUDED.visi,
      gagal_ai = ig_pemakaian_harian.gagal_ai + EXCLUDED.gagal_ai`;
}

// ---------------------------------------------------------------------------
// Akun sumber
// ---------------------------------------------------------------------------

export async function akunAktif(maks: number): Promise<AkunSumber[]> {
  const baris = await db.$queryRaw<{ username: string; kursor_baru: Date | null; pertama_selesai: boolean }[]>`
    SELECT username, kursor_baru, pertama_selesai FROM ig_akun_sumber WHERE aktif ORDER BY created_at, username LIMIT ${maks}`;
  return baris.map((b) => ({ username: b.username, kursorBaru: b.kursor_baru, pertamaSelesai: b.pertama_selesai }));
}

export async function tandaiAkun(
  username: string,
  h: { ok: true; pertamaSelesai?: boolean } | { ok: false; galat: string },
): Promise<void> {
  await withServiceContext((tx) =>
    h.ok
      ? tx.$executeRaw`
          UPDATE ig_akun_sumber SET terakhir_ambil_ok = now(), terakhir_galat = NULL, terakhir_galat_pada = NULL,
            pertama_selesai = pertama_selesai OR ${h.pertamaSelesai ?? false}
          WHERE username = ${username}`
      : tx.$executeRaw`
          UPDATE ig_akun_sumber SET terakhir_galat = ${h.galat.slice(0, 500)}, terakhir_galat_pada = now()
          WHERE username = ${username}`,
  );
}

// ---------------------------------------------------------------------------
// Antrean
// ---------------------------------------------------------------------------

/** Masukkan postingan (kode ganda diabaikan) lalu majukan checkpoint akun. Mengembalikan jumlah baris baru. */
export async function sisipkanPos(akun: string, pos: readonly PosGraph[]): Promise<number> {
  let n = 0;
  for (const p of pos) {
    n += await db.$executeRaw`
      INSERT INTO ig_antrean (kode, media_id, akun, permalink, waktu_pos, caption, media, hash_caption)
      VALUES (${p.kode}, ${p.mediaId}, ${akun}, ${p.permalink}, ${new Date(p.waktu)}, ${p.caption},
              ${JSON.stringify({ jenis: p.jenis, gambar: p.gambar })}::jsonb, ${kunciCaption(p.caption)})
      ON CONFLICT (kode) DO NOTHING`;
  }
  const terbaru = pos.reduce<string | null>((m, p) => (!m || p.waktu > m ? p.waktu : m), null);
  // ig_akun_sumber diaudit: tulis lewat konteks layanan agar tercatat sebagai 'sistem' (K-09, review M-3).
  if (terbaru)
    await withServiceContext((tx) => tx.$executeRaw`
      UPDATE ig_akun_sumber SET kursor_baru = greatest(coalesce(kursor_baru, '-infinity'::timestamptz), ${new Date(terbaru)})
      WHERE username = ${akun}`);
  return n;
}

export async function pulihkanBasi(): Promise<number> {
  return db.$executeRaw`
    UPDATE ig_antrean SET
      status = CASE WHEN percobaan >= ${MAKS_PERCOBAAN} THEN 'GAGAL' ELSE 'ANTRE' END,
      galat = CASE WHEN percobaan >= ${MAKS_PERCOBAAN} THEN 'Pemrosesan terputus berulang kali.' ELSE galat END,
      media = CASE WHEN percobaan >= ${MAKS_PERCOBAAN} THEN '{}'::jsonb ELSE media END,
      selesai_pada = CASE WHEN percobaan >= ${MAKS_PERCOBAAN} THEN now() ELSE NULL END,
      diklaim_pada = NULL
    WHERE status = 'DIPROSES' AND diklaim_pada < now() - interval '10 minutes'`;
}

/** Postingan yang menunggu terlalu lama (> 45 hari) tidak lagi diproses. */
export async function kedaluwarsakan(): Promise<number> {
  return db.$executeRaw`
    UPDATE ig_antrean SET status = 'KEDALUWARSA', caption = '', media = '{}'::jsonb, selesai_pada = now()
    WHERE status = 'ANTRE' AND waktu_pos < now() - make_interval(days => ${UMUR_MAKS_HARI})`;
}

type BarisAntre = {
  kode: string;
  media_id: string;
  akun: string;
  permalink: string;
  waktu_pos: Date;
  caption: string;
  media: { jenis?: JenisMedia; gambar?: string[] } | null;
  hash_caption: string;
  percobaan: number;
};

/** `kecuali`: postingan yang sudah dicoba di jalan ini (tidak diklaim ulang dalam jalan yang sama). */
export async function klaimBerikut(terbaruDulu: boolean, kecuali: readonly string[] = []): Promise<PosAntre | null> {
  const lewati = [...kecuali];
  const baris = terbaruDulu
    ? await db.$queryRaw<BarisAntre[]>`
        UPDATE ig_antrean SET status = 'DIPROSES', diklaim_pada = now(), percobaan = percobaan + 1
        WHERE kode = (SELECT kode FROM ig_antrean WHERE status = 'ANTRE' AND kode <> ALL(${lewati}::text[]) ORDER BY waktu_pos DESC LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING kode, media_id, akun, permalink, waktu_pos, caption, media, hash_caption, percobaan`
    : await db.$queryRaw<BarisAntre[]>`
        UPDATE ig_antrean SET status = 'DIPROSES', diklaim_pada = now(), percobaan = percobaan + 1
        WHERE kode = (SELECT kode FROM ig_antrean WHERE status = 'ANTRE' AND kode <> ALL(${lewati}::text[]) ORDER BY waktu_pos ASC LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING kode, media_id, akun, permalink, waktu_pos, caption, media, hash_caption, percobaan`;
  const b = baris[0];
  if (!b) return null;
  return {
    kode: b.kode,
    mediaId: b.media_id,
    akun: b.akun,
    permalink: b.permalink,
    waktu: b.waktu_pos.toISOString(),
    caption: b.caption,
    jenis: b.media?.jenis ?? 'IMAGE',
    gambar: Array.isArray(b.media?.gambar) ? b.media.gambar.filter((g): g is string => typeof g === 'string') : [],
    hashCaption: b.hash_caption,
    percobaan: b.percobaan,
  };
}

export async function selesaikan(kode: string, hasil: HasilPos, lombaId: string | null, pakaiVisi: boolean): Promise<void> {
  await db.$executeRaw`
    UPDATE ig_antrean SET status = 'SELESAI', hasil = ${hasil}, lomba_id = ${lombaId}::uuid, pakai_visi = ${pakaiVisi},
      caption = '', media = '{}'::jsonb, galat = NULL, diklaim_pada = NULL, selesai_pada = now()
    WHERE kode = ${kode}`;
}

/**
 * Kembali ke ANTRE untuk dicoba jalan berikutnya; setelah 3 percobaan (atau `permanen`) menjadi GAGAL (bisa "Coba
 * lagi"). Baris GAGAL tidak menyimpan URL media (sudah kedaluwarsa); caption disimpan untuk "Coba lagi" dan ikut
 * terhapus oleh retensi 90 hari (review I-6).
 */
export async function gagalkan(kode: string, galat: string, permanen = false): Promise<void> {
  await db.$executeRaw`
    UPDATE ig_antrean SET status = CASE WHEN ${permanen} OR percobaan >= ${MAKS_PERCOBAAN} THEN 'GAGAL' ELSE 'ANTRE' END,
      galat = ${galat.slice(0, 500)}, diklaim_pada = NULL,
      media = CASE WHEN ${permanen} OR percobaan >= ${MAKS_PERCOBAAN} THEN '{}'::jsonb ELSE media END,
      selesai_pada = CASE WHEN ${permanen} OR percobaan >= ${MAKS_PERCOBAAN} THEN now() ELSE NULL END
    WHERE kode = ${kode}`;
}

export async function cobaLagi(kode: string): Promise<boolean> {
  const n = await db.$executeRaw`
    UPDATE ig_antrean SET status = 'ANTRE', percobaan = 0, galat = NULL, selesai_pada = NULL
    WHERE kode = ${kode} AND status = 'GAGAL'`;
  return n === 1;
}

/** Postingan lain yang sudah selesai dengan caption sama (repost lintas akun). */
export async function kembarHash(hash: string, kecualiKode: string): Promise<{ kode: string; lombaId: string | null; hasil: HasilPos | null } | null> {
  if (!hash) return null;
  const [b] = await db.$queryRaw<{ kode: string; lomba_id: string | null; hasil: HasilPos | null }[]>`
    SELECT kode, lomba_id::text, hasil FROM ig_antrean
    WHERE hash_caption = ${hash} AND status = 'SELESAI' AND kode <> ${kecualiKode}
    ORDER BY selesai_pada LIMIT 1`;
  return b ? { kode: b.kode, lombaId: b.lomba_id, hasil: b.hasil } : null;
}

export interface HitunganAntrean {
  antre: number;
  diproses: number;
  gagal: number;
  /** Hasil postingan yang selesai dalam 7 hari terakhir. */
  selesai7: Partial<Record<HasilPos, number>>;
}

export async function hitungAntrean(): Promise<HitunganAntrean> {
  const [s] = await db.$queryRaw<{ antre: number; diproses: number; gagal: number }[]>`
    SELECT count(*) FILTER (WHERE status = 'ANTRE')::int AS antre,
           count(*) FILTER (WHERE status = 'DIPROSES')::int AS diproses,
           count(*) FILTER (WHERE status = 'GAGAL')::int AS gagal
    FROM ig_antrean`;
  const hasil = await db.$queryRaw<{ hasil: HasilPos; n: number }[]>`
    SELECT hasil, count(*)::int AS n FROM ig_antrean
    WHERE status = 'SELESAI' AND selesai_pada > now() - interval '7 days' AND hasil IS NOT NULL
    GROUP BY hasil`;
  return { antre: s?.antre ?? 0, diproses: s?.diproses ?? 0, gagal: s?.gagal ?? 0, selesai7: Object.fromEntries(hasil.map((h) => [h.hasil, h.n])) };
}

/** Retensi 90 hari (kepatuhan Meta §8). `k`: transaksi cron harian, atau klien bawaan. */
export async function bersihkanLama(k: Pick<typeof db, '$executeRaw'> = db): Promise<number> {
  return k.$executeRaw`
    DELETE FROM ig_antrean
    WHERE status IN ('SELESAI', 'GAGAL', 'KEDALUWARSA') AND coalesce(selesai_pada, created_at) < now() - interval '90 days'`;
}
