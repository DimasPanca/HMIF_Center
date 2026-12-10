/**
 * Menulis hasil impor Instagram ke tabel `lomba` periode aktif (ADR-085, spec §6.3). SERVER-ONLY.
 *
 * LOMBA_BARU → KANDIDAT_AI (menunggu persetujuan pengurus, alur ADR-073). PERPANJANG → tenggat diperbarui
 * dan dicatat di `validasi.riwayat`; lomba yang sudah TERVERIFIKASI ditandai `perlu_cek_ulang` tanpa
 * mengubah status. DIPERBARUI → hanya kolom yang masih kosong diisi (isian pengurus tidak ditimpa).
 */
import { db } from '@/lib/db/client';
import { withServiceContext } from '@/lib/db/with-audit-context';
import type { DrafLomba } from '@/lib/radar/urai-ekstrak';

import { edisiDari, type Keputusan, type LombaAda } from './dedup';

if (typeof window !== 'undefined') throw new Error('lib/ig/simpan.ts adalah modul server-only.');

export interface SumberPos {
  akun: string;
  permalink: string;
  kode: string;
}

const tgl = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const isi = (v: string) => (v ? v : null);

export async function muatLombaAktif(): Promise<{ periodeId: string; ada: LombaAda[] } | null> {
  const [p] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  if (!p) return null;
  const baris = await db.$queryRaw<
    { id: string; nama: string; penyelenggara: string; edisi: string | null; buka_daftar: Date | null; tenggat: Date | null; status: string; kosong: string[] }[]
  >`
    SELECT id::text, nama, penyelenggara, edisi, buka_daftar, tenggat, status,
      array_remove(ARRAY[
        CASE WHEN penyelenggara = '' THEN 'penyelenggara' END,
        CASE WHEN buka_daftar IS NULL THEN 'buka_daftar' END,
        CASE WHEN pelaksanaan IS NULL THEN 'pelaksanaan' END,
        CASE WHEN pelaksanaan_teks IS NULL THEN 'pelaksanaan_teks' END,
        CASE WHEN biaya IS NULL THEN 'biaya' END,
        CASE WHEN hadiah IS NULL THEN 'hadiah' END,
        CASE WHEN format IS NULL THEN 'format' END,
        CASE WHEN lokasi IS NULL THEN 'lokasi' END,
        CASE WHEN sasaran IS NULL THEN 'sasaran' END,
        CASE WHEN tema IS NULL THEN 'tema' END,
        CASE WHEN tautan_panduan IS NULL THEN 'tautan_panduan' END,
        CASE WHEN edisi IS NULL THEN 'edisi' END
      ], NULL) AS kosong
    FROM lomba WHERE periode_id = ${p.id}::uuid AND status <> 'DITOLAK'`;
  return {
    periodeId: p.id,
    ada: baris.map((b) => ({
      id: b.id,
      nama: b.nama,
      penyelenggara: b.penyelenggara,
      edisi: edisiDari(b.edisi ?? '', b.nama),
      buka_daftar: tgl(b.buka_daftar),
      tenggat: tgl(b.tenggat),
      status: b.status,
      kosong: b.kosong,
    })),
  };
}

function riwayat(jenis: string, s: SumberPos, d: DrafLomba) {
  return JSON.stringify([{ jenis, pada: new Date().toISOString(), sumber: `instagram @${s.akun}`, url: s.permalink, tenggat: d.tenggat || null }]);
}

/** Mengembalikan id lomba yang terkait; `null` bila lomba baru bentrok dengan baris yang sudah ada (indeks unik). */
export async function simpanKandidat(
  periodeId: string,
  kep: Keputusan,
  d: DrafLomba,
  jenis: 'AKADEMIK' | 'NON_AKADEMIK',
  s: SumberPos,
): Promise<string | null> {
  if (kep.hasil === 'REPOST') return kep.lombaId;
  return withServiceContext(async (tx) => {
    if (kep.hasil === 'LOMBA_BARU') {
      const validasi = {
        putusan: 'LULUS',
        alasan: [{ kode: 'OTOMATIS', pesan: `Data otomatis dari Instagram @${s.akun}, dibaca AI. Cek ulang sebelum disebarkan.` }],
        url: s.permalink,
        bukti: [],
        asal: `instagram @${s.akun}`,
        diambil: new Date().toISOString(),
        pos_ig: s.kode,
        keyakinan: d.keyakinan,
        sumber_graph: true,
      };
      const edisi = edisiDari(d.edisi, d.nama) ?? isi(d.edisi);
      const [b] = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO lomba (periode_id, jenis, nama, kategori, bidang, penyelenggara, keterangan, tenggat, tenggat_teks, tautan, catatan,
          status, validasi, buka_daftar, pelaksanaan, pelaksanaan_teks, biaya, hadiah, format, lokasi, sasaran, tema, tautan_panduan, edisi)
        VALUES (${periodeId}::uuid, ${jenis}, ${d.nama}, ${d.kategori}, ${d.bidang}, ${d.penyelenggara}, ${d.keterangan},
          ${isi(d.tenggat)}::date, ${d.tenggat_teks}, ${d.tautan || s.permalink}, ${d.catatan}, 'KANDIDAT_AI', ${JSON.stringify(validasi)}::jsonb,
          ${isi(d.buka_daftar)}::date, ${isi(d.pelaksanaan)}::date, ${isi(d.pelaksanaan_teks)}, ${isi(d.biaya)}, ${isi(d.hadiah)},
          ${isi(d.format)}, ${isi(d.lokasi)}, ${isi(d.sasaran)}, ${isi(d.tema)}, ${isi(d.tautan_panduan)}, ${edisi})
        ON CONFLICT DO NOTHING
        RETURNING id::text`;
      return b?.id ?? null;
    }
    if (kep.hasil === 'PERPANJANG') {
      await tx.$executeRaw`
        UPDATE lomba SET tenggat = ${d.tenggat}::date,
          tenggat_teks = CASE WHEN ${d.tenggat_teks} <> '' THEN ${d.tenggat_teks} ELSE tenggat_teks END,
          validasi = jsonb_set(coalesce(validasi, '{}'::jsonb), '{riwayat}',
                       coalesce(validasi->'riwayat', '[]'::jsonb) || ${riwayat('PERPANJANG', s, d)}::jsonb)
                     || CASE WHEN status = 'TERVERIFIKASI' THEN '{"perlu_cek_ulang": true}'::jsonb ELSE '{}'::jsonb END
        WHERE id = ${kep.lombaId}::uuid AND (tenggat IS NULL OR tenggat < ${d.tenggat}::date)`;
      return kep.lombaId;
    }
    // DIPERBARUI: hanya kolom kosong yang disebut keputusan.
    const k = new Set(kep.isi);
    const pilih = (kolom: string, v: string) => (k.has(kolom) && v ? v : null);
    await tx.$executeRaw`
      UPDATE lomba SET
        tenggat = coalesce(tenggat, ${pilih('tenggat', d.tenggat)}::date),
        penyelenggara = CASE WHEN penyelenggara = '' AND ${pilih('penyelenggara', d.penyelenggara)}::text IS NOT NULL THEN ${d.penyelenggara} ELSE penyelenggara END,
        buka_daftar = coalesce(buka_daftar, ${pilih('buka_daftar', d.buka_daftar)}::date),
        pelaksanaan = coalesce(pelaksanaan, ${pilih('pelaksanaan', d.pelaksanaan)}::date),
        pelaksanaan_teks = coalesce(pelaksanaan_teks, ${pilih('pelaksanaan_teks', d.pelaksanaan_teks)}),
        biaya = coalesce(biaya, ${pilih('biaya', d.biaya)}),
        hadiah = coalesce(hadiah, ${pilih('hadiah', d.hadiah)}),
        format = coalesce(format, ${pilih('format', d.format)}),
        lokasi = coalesce(lokasi, ${pilih('lokasi', d.lokasi)}),
        sasaran = coalesce(sasaran, ${pilih('sasaran', d.sasaran)}),
        tema = coalesce(tema, ${pilih('tema', d.tema)}),
        tautan_panduan = coalesce(tautan_panduan, ${pilih('tautan_panduan', d.tautan_panduan)}),
        edisi = coalesce(edisi, ${pilih('edisi', d.edisi)}),
        validasi = jsonb_set(coalesce(validasi, '{}'::jsonb), '{riwayat}',
                     coalesce(validasi->'riwayat', '[]'::jsonb) || ${riwayat('DIPERBARUI', s, d)}::jsonb)
                   || CASE WHEN status = 'TERVERIFIKASI' THEN '{"perlu_cek_ulang": true}'::jsonb ELSE '{}'::jsonb END
      WHERE id = ${kep.lombaId}::uuid`;
    return kep.lombaId;
  }, { timeout: 30_000 });
}
