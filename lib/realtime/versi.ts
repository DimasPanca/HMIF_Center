/**
 * Sidik versi per kanal "realtime" (ADR-078). SERVER-ONLY.
 *
 * Supabase Realtime (soket + postgres_changes) diganti pemeriksaan berkala: peramban menanyakan sidik
 * kanal setiap beberapa detik, dan memuat ulang datanya hanya bila sidiknya berubah. Sidik = md5 dari id
 * dan cap waktu/revisi baris yang relevan; tidak memuat isi data apa pun.
 */

import { z } from 'zod';

import { db } from '@/lib/db/client';

if (typeof window !== 'undefined') throw new Error('lib/realtime/versi.ts adalah modul server-only.');

const uuid = z.uuid();

/** `null` bila nama kanal tidak dikenal atau id-nya bukan UUID. */
export async function versiKanal(kanal: string): Promise<string | null> {
  const [jenis, id] = kanal.split(':');
  if (!id || !uuid.safeParse(id).success) return null;
  if (jenis === 'proker') {
    const [r] = await db.$queryRaw<{ v: string }[]>`
      SELECT md5(
        coalesce((SELECT string_agg(id::text || updated_at::text, ',' ORDER BY id) FROM proker WHERE periode_id = ${id}::uuid), '') || '|' ||
        coalesce((SELECT string_agg(id::text || rentang::text, ',' ORDER BY id) FROM proker_lock WHERE periode_id = ${id}::uuid), '') || '|' ||
        coalesce((SELECT sum(revision)::text || max(changed_at)::text FROM proker_progress_signal WHERE periode_id = ${id}::uuid), '')
      ) AS v`;
    return r?.v ?? null;
  }
  if (jenis === 'gantt') {
    const [r] = await db.$queryRaw<{ v: string }[]>`
      SELECT md5(
        coalesce((SELECT string_agg(id::text || updated_at::text, ',' ORDER BY id) FROM gantt_task WHERE chart_id = ${id}::uuid), '') || '|' ||
        coalesce((SELECT string_agg(md5(row_to_json(g)::text), ',' ORDER BY g.id) FROM gantt_group g WHERE g.chart_id = ${id}::uuid), '')
      ) AS v`;
    return r?.v ?? null;
  }
  if (jenis === 'kendala-kritis') {
    const [r] = await db.$queryRaw<{ v: string }[]>`
      SELECT md5(coalesce(string_agg(id::text || updated_at::text || prioritas::text, ',' ORDER BY id), '')) AS v
      FROM kendala WHERE periode_id = ${id}::uuid`;
    return r?.v ?? null;
  }
  return null;
}
