import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';

/**
 * Aksi `notulensi.buat` (ADR-080): POST /api/notulensi. Dhana menyusun kerangka rapat
 * (judul, waktu, tempat, ringkasan, keputusan, action item). Kehadiran, pemimpin, notulis,
 * dan PIC (orang) TIDAK diisi; pengguna melengkapinya di editor notulensi.
 */
const tanggal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal harus YYYY-MM-DD.');
const jam = z.string().regex(/^\d{2}:\d{2}$/, 'Waktu harus HH:MM.');

const SkemaIsiNotulensi = z
  .object({
    judul: z.string().trim().min(1).max(300),
    tanggal,
    waktu_mulai: jam.optional(),
    waktu_selesai: jam.optional(),
    tempat: z.string().trim().max(300).optional(),
    ringkasan: z.string().trim().max(8000).optional(),
    keputusan: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    action_items: z
      .array(z.object({ tugas: z.string().trim().min(1).max(500), deadline: tanggal.optional() }))
      .max(20)
      .default([]),
  })
  .refine((v) => !(v.waktu_mulai && v.waktu_selesai) || v.waktu_selesai > v.waktu_mulai, {
    message: 'Waktu selesai harus setelah waktu mulai.',
    path: ['waktu_selesai'],
  });

/** Ringkasan teks → dokumen ProseMirror: satu paragraf per blok yang dipisah baris kosong. */
function keDokumen(teks: string | undefined) {
  const blok = (teks ?? '')
    .split(/\n\s*\n/)
    .map((b) => b.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (blok.length === 0) return { type: 'doc', content: [{ type: 'paragraph' }] };
  return { type: 'doc', content: blok.map((b) => ({ type: 'paragraph', content: [{ type: 'text', text: b }] })) };
}

export const aksiNotulensi: AksiDhana = {
  kode: 'notulensi.buat',
  label: 'Buat notulensi rapat',
  izin: 'notulensi.create',
  petunjuk:
    'Membuat notulensi rapat. tanggal YYYY-MM-DD, waktu HH:MM. ringkasan = isi pembahasan (pisahkan topik dengan baris kosong). keputusan = daftar keputusan rapat. action_items = tugas tindak lanjut {tugas, deadline}. JANGAN isi nama peserta, pemimpin, notulis, atau PIC; pengguna mengisinya sendiri. Departemen (opsional; kosong = rapat organisasi) di rujukan departemen_id.',
  skemaAi: SkemaIsiNotulensi as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [{ medan: 'departemen_id', jenis: 'departemen', wajib: false }],
  langkah(isi, rujukan) {
    const d = SkemaIsiNotulensi.parse(isi);
    return [
      {
        metode: 'POST',
        url: '/api/notulensi',
        body: {
          judul: d.judul,
          tanggal: d.tanggal,
          waktu_mulai: d.waktu_mulai ?? null,
          waktu_selesai: d.waktu_selesai ?? null,
          tempat: d.tempat || null,
          pemimpin_id: null,
          notulis_id: null,
          departemen_id: rujukan.departemen_id ?? null,
          konten: keDokumen(d.ringkasan),
          keputusan: d.keputusan,
          kehadiran: [],
          action_items: d.action_items.map((a) => ({ tugas: a.tugas, pic_id: null, deadline: a.deadline ?? null, departemen_id: null })),
        },
      },
    ];
  },
  tautanHasil: (id) => `/sekretariat/notulensi/${id}`,
};
