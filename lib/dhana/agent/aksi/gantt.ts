import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';

/**
 * Aksi `gantt.task` (ADR-080): satu grup baru berisi 1-15 task di Gantt departemen.
 * Langkah: POST grup, lalu POST tiap task dengan `group_id` = id grup tadi (`{id}`).
 */
const tanggal = z.iso.date();
const SkemaIsiGantt = z.object({
  grup: z.string().trim().min(1).max(120),
  tasks: z
    .array(
      z
        .object({ nama: z.string().trim().min(1).max(200), tanggal_mulai: tanggal, tanggal_selesai: tanggal, is_milestone: z.boolean().default(false) })
        .refine((t) => t.tanggal_selesai >= t.tanggal_mulai, { message: 'Tanggal selesai tidak boleh mendahului tanggal mulai.', path: ['tanggal_selesai'] }),
    )
    .min(1)
    .max(15),
});

export const aksiGantt: AksiDhana = {
  kode: 'gantt.task',
  label: 'Tambah timeline Gantt',
  izin: 'gantt.create',
  petunjuk:
    'Menambah satu GRUP baru berisi 1-15 task ke Gantt departemen (mis. "Persiapan Seminar": cari pembicara, publikasi, gladi). Tiap task punya nama, tanggal_mulai, tanggal_selesai (YYYY-MM-DD, selesai >= mulai) dan is_milestone untuk titik penting. Chart di rujukan chartId.',
  skemaAi: SkemaIsiGantt as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [{ medan: 'chartId', jenis: 'chart_gantt', wajib: true }],
  langkah(isi, rujukan) {
    const d = SkemaIsiGantt.parse(isi);
    const url = `/api/gantt/${encodeURIComponent(rujukan.chartId ?? '')}`;
    return [
      { metode: 'POST', url, body: { jenis: 'grup', data: { nama: d.grup } } },
      ...d.tasks.map((t) => ({
        metode: 'POST' as const,
        url,
        body: { jenis: 'task', data: { group_id: '{id}', ...t, progres: 0, bergantung_pada: [] } },
      })),
    ];
  },
  tautanHasil: (_id, rujukan) => `/gantt/${rujukan?.chartId ?? ''}`,
};
