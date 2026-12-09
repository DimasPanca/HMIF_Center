import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';

/** Aksi `kanban.buat` (ADR-080): POST /api/kanban. Penanggung jawab dipilih sendiri di papan. */
const SkemaIsiKanban = z.object({
  judul: z.string().trim().min(1).max(160),
  deskripsi: z.string().trim().max(2000).optional(),
  prioritas: z.enum(['RENDAH', 'SEDANG', 'TINGGI', 'KRITIS']).default('SEDANG'),
  deadline: z.iso.date().optional(),
});

export const aksiKanban: AksiDhana = {
  kode: 'kanban.buat',
  label: 'Tambah kartu Kanban',
  izin: 'kanban.create',
  petunjuk:
    'Menambah SATU kartu tugas di Kanban departemen (kolom To Do). Judul singkat berupa tugas; deskripsi berisi rincian/langkah; prioritas RENDAH|SEDANG|TINGGI|KRITIS; deadline YYYY-MM-DD bila disebut. Departemen di rujukan departemen_id, proker terkait (opsional) di proker_id. Jangan isi penanggung jawab.',
  skemaAi: SkemaIsiKanban as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [
    { medan: 'departemen_id', jenis: 'departemen', wajib: true },
    { medan: 'proker_id', jenis: 'proker', wajib: false },
  ],
  langkah(isi, rujukan) {
    const d = SkemaIsiKanban.parse(isi);
    return [
      {
        metode: 'POST',
        url: '/api/kanban',
        body: {
          departemen_id: rujukan.departemen_id,
          proker_id: rujukan.proker_id ?? null,
          judul: d.judul,
          deskripsi: d.deskripsi || null,
          prioritas: d.prioritas,
          assignee_id: null,
          deadline: d.deadline ?? null,
        },
      },
    ];
  },
  tautanHasil: () => '/departemen/kanban',
};
