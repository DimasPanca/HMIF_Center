import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';

/** Aksi `ruangan.booking` (ADR-080): POST /api/ruangan/booking. Ruangan dipilih lewat rujukan. */
const jamSah = /^([01]\d|2[0-3]):[0-5]\d$/;
const SkemaIsiBooking = z
  .object({
    kegiatan: z.string().trim().min(1).max(200),
    tanggal: z.iso.date(),
    waktu_mulai: z.string().regex(jamSah, 'Jam mulai JJ:MM.'),
    waktu_selesai: z.string().regex(jamSah, 'Jam selesai JJ:MM.').optional(),
    jumlah_peserta: z.int().min(1).max(100_000).optional(),
    keperluan: z.string().trim().max(500).optional(),
  })
  .refine((b) => !b.waktu_selesai || b.waktu_selesai > b.waktu_mulai, {
    message: 'Jam selesai harus sesudah jam mulai.',
    path: ['waktu_selesai'],
  });

export const aksiRuangan: AksiDhana = {
  kode: 'ruangan.booking',
  label: 'Booking ruangan',
  izin: 'ruangan.create',
  petunjuk:
    'Mencatat booking ruangan. kegiatan = nama acara; tanggal YYYY-MM-DD; waktu_mulai/waktu_selesai JJ:MM (24 jam); jumlah_peserta bila disebut; keperluan opsional. Ruangan di rujukan ruangan_id (wajib). Bentrok jadwal diperiksa saat konfirmasi.',
  skemaAi: SkemaIsiBooking as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [{ medan: 'ruangan_id', jenis: 'ruangan', wajib: true }],
  langkah(isi, rujukan) {
    const d = SkemaIsiBooking.parse(isi);
    return [
      {
        metode: 'POST',
        url: '/api/ruangan/booking',
        body: {
          ruangan_id: rujukan.ruangan_id,
          kegiatan: d.kegiatan,
          tanggal: d.tanggal,
          waktu_mulai: d.waktu_mulai,
          waktu_selesai: d.waktu_selesai ?? null,
          jumlah_peserta: d.jumlah_peserta ?? null,
          keperluan: d.keperluan || null,
        },
      },
    ];
  },
  tautanHasil: () => '/sekretariat/ruangan',
};
