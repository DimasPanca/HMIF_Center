/**
 * Rekap evaluasi proker Kaderisasi (KT1, LK, dst.) dari form kategori EVALUASI (ADR-068). SERVER-ONLY.
 *
 * Sumbernya form evaluasi yang dibuat panitia di tab Formulir acara. Di sini hanya agregat:
 * jumlah responden, rerata setiap pertanyaan skala, dan beberapa saran terbaru tanpa nama
 * responden, supaya Kaderisasi bisa membandingkan antar-acara tanpa membuka form satu per satu.
 */

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';

import { bacaRuang } from '../akses';
import { subjekDari } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kaderisasi/evaluasi-proker.ts adalah modul server-only.');

export interface RekapSkala {
  judul: string;
  rerata: number | null;
  maks: number;
  dijawab: number;
}

export interface RekapEvaluasi {
  form_id: string;
  judul: string;
  proker: string;
  status: string;
  responden: number;
  /** Rerata semua pertanyaan skala, dinormalkan ke 0–100. */
  indeks: number | null;
  skala: RekapSkala[];
  saran: string[];
}

export async function rekapEvaluasiProker(konteks: Konteks): Promise<RekapEvaluasi[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  const form = await db.$queryRaw<
    { id: string; judul: string; proker: string; status: string; responden: number }[]
  >`
    SELECT f.id::text, f.judul, p.nama AS proker, f.status,
           (SELECT count(*)::int FROM form_respons r WHERE r.form_id = f.id) AS responden
    FROM form f
    JOIN kepanitiaan k ON k.id = f.kepanitiaan_id
    JOIN proker p ON p.id = k.proker_id
    JOIN departemen d ON d.id = p.departemen_id
    WHERE d.kode = 'KAD' AND f.kategori = 'EVALUASI' AND f.periode_id = ${konteks.periodeId}::uuid
    ORDER BY COALESCE(p.tanggal_hari_h_mulai, f.created_at::date) DESC
    LIMIT 50`;
  if (!form.length) return [];
  const ids = form.map((f) => f.id);

  const skala = await db.$queryRaw<
    {
      form_id: string;
      judul: string;
      urutan: number;
      maks: number;
      min: number;
      rerata: number | null;
      dijawab: number;
    }[]
  >`
    SELECT q.form_id::text, q.judul, q.urutan,
           COALESCE((q.opsi->>'skala_maks')::int, 5) AS maks,
           COALESCE((q.opsi->>'skala_min')::int, 1) AS min,
           avg(j.nilai_angka)::float8 AS rerata, count(j.id)::int AS dijawab
    FROM form_pertanyaan q
    JOIN form_bagian b ON b.id = q.bagian_id
    LEFT JOIN form_jawaban j ON j.pertanyaan_id = q.id AND j.nilai_angka IS NOT NULL
    WHERE q.form_id = ANY(${ids}::uuid[]) AND q.tipe = 'SKALA' AND q.diarsipkan_at IS NULL
    GROUP BY q.id, b.urutan
    ORDER BY b.urutan, q.urutan`;

  const saran = await db.$queryRaw<{ form_id: string; teks: string }[]>`
    SELECT form_id, teks FROM (
      SELECT q.form_id::text AS form_id, j.nilai_teks AS teks,
             row_number() OVER (PARTITION BY q.form_id ORDER BY r.dikirim_at DESC) AS n
      FROM form_jawaban j
      JOIN form_pertanyaan q ON q.id = j.pertanyaan_id
      JOIN form_respons r ON r.id = j.respons_id
      WHERE q.form_id = ANY(${ids}::uuid[]) AND q.tipe = 'PARAGRAF' AND q.peran IS NULL
        AND length(trim(j.nilai_teks)) >= 3
    ) t WHERE n <= 5`;

  return form.map((f) => {
    const s = skala.filter((x) => x.form_id === f.id);
    const terisi = s.filter((x) => x.rerata !== null && x.maks > x.min);
    const indeks = terisi.length
      ? Math.round(
          (terisi.reduce((a, x) => a + (x.rerata! - x.min) / (x.maks - x.min), 0) / terisi.length) *
            100,
        )
      : null;
    return {
      form_id: f.id,
      judul: f.judul,
      proker: f.proker,
      status: f.status,
      responden: f.responden,
      indeks,
      skala: s.map((x) => ({
        judul: x.judul,
        rerata: x.rerata === null ? null : Math.round(x.rerata * 100) / 100,
        maks: x.maks,
        dijawab: x.dijawab,
      })),
      saran: saran.filter((x) => x.form_id === f.id).map((x) => x.teks),
    };
  });
}
