import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';
import { PRIORITAS } from '@/lib/kendala/skema';

/** Aksi `kendala.buat` (ADR-080): POST /api/kendala. Penanggung jawab dipilih sendiri. */
const SkemaIsiKendala = z.object({
  judul: z.string().trim().min(1).max(200),
  deskripsi: z.string().trim().min(1).max(5000),
  prioritas: z.enum(PRIORITAS).default('SEDANG'),
});

export const aksiKendala: AksiDhana = {
  kode: 'kendala.buat',
  label: 'Laporkan kendala',
  izin: 'kendala.create',
  petunjuk:
    'Melaporkan kendala departemen. Judul ringkas; deskripsi menjelaskan masalah, dampak, dan yang sudah dicoba. Prioritas RENDAH|SEDANG|TINGGI|KRITIS (KRITIS hanya bila mengancam acara/proker; langsung terlihat Ketua). Departemen di rujukan departemen_id, proker terkait (opsional) di proker_id.',
  skemaAi: SkemaIsiKendala as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [
    { medan: 'departemen_id', jenis: 'departemen', wajib: true },
    { medan: 'proker_id', jenis: 'proker', wajib: false },
  ],
  langkah(isi, rujukan) {
    const d = SkemaIsiKendala.parse(isi);
    return [
      {
        metode: 'POST',
        url: '/api/kendala',
        body: { departemen_id: rujukan.departemen_id, ...d, assignee_id: null, proker_id: rujukan.proker_id ?? null },
      },
    ];
  },
  tautanHasil: (id) => `/departemen/kendala/${id}`,
};
