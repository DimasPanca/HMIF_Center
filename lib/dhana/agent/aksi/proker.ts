import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';
import { SkemaPolaUlang, SkemaProker, SUMBER_DANA } from '@/lib/proker/schema';

/**
 * Aksi `proker.buat` (ADR-080): POST /api/proker. Proker SELALU berstatus DRAFT (buatProker);
 * pengusul tetap harus membukanya, melengkapi wizard, lalu mengajukan ke Ketua/Wakil.
 * Departemen dipilih lewat rujukan; penanggung jawab (orang) tidak pernah diisi Dhana.
 */
const ID_CONTOH = '00000000-0000-4000-8000-000000000000';
const tanggal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD.');

const SkemaIsiProker = z
  .object({
    kategori: z.enum(['TERJADWAL', 'BERKALA', 'RESPONSIF']),
    nama: z.string().trim().min(3).max(200),
    deskripsi: z.string().trim().max(4000).optional(),
    tujuan: z.string().trim().max(4000).optional(),
    sasaran: z.string().trim().max(4000).optional(),
    estimasi_peserta: z.int().positive().optional(),
    estimasi_anggaran: z.number().nonnegative().optional(),
    sumber_dana: z.array(z.enum(SUMBER_DANA)).optional(),
    tanggal_mulai_persiapan: tanggal.optional(),
    tanggal_hari_h_mulai: tanggal.optional(),
    tanggal_hari_h_selesai: tanggal.optional(),
    pola_ulang: SkemaPolaUlang.optional(),
  })
  // Aturan per kategori (tanggal wajib, persiapan 15-45 hari) = aturan route; diperiksa di sini juga
  // supaya kesalahan tampil di kartu sebelum dikonfirmasi.
  .superRefine((v, ctx) => {
    const p = SkemaProker.safeParse({ ...v, departemen_id: ID_CONTOH });
    if (!p.success) for (const i of p.error.issues) ctx.addIssue({ code: 'custom', path: i.path, message: i.message });
  });

export const aksiProker: AksiDhana = {
  kode: 'proker.buat',
  label: 'Buat draf program kerja',
  izin: 'proker.create',
  petunjuk: [
    'Membuat DRAF program kerja. Draf ini BELUM diajukan: pengusul tetap membuka proker, melengkapi wizard (kepanitiaan, Gantt), lalu menekan Ajukan; Ketua/Wakil yang menyetujui.',
    'Kategori: TERJADWAL (acara besar; wajib tanggal_mulai_persiapan, tanggal_hari_h_mulai, tanggal_hari_h_selesai; persiapan 15-45 hari sebelum hari-H), BERKALA (rutin; wajib pola_ulang {frekuensi MINGGUAN|BULANAN, hari [SENIN..MINGGU], mulai, selesai}), RESPONSIF (insidental; wajib tanggal hari-H).',
    'Tanggal format YYYY-MM-DD. sumber_dana: KAS_HIMPUNAN, IURAN_PESERTA, SPONSOR, DANA_FAKULTAS. Isi deskripsi, tujuan, sasaran dengan kalimat yang jelas. Departemen di rujukan departemen_id. Jangan isi penanggung jawab.',
  ].join(' '),
  skemaAi: SkemaIsiProker as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [{ medan: 'departemen_id', jenis: 'departemen', wajib: true }],
  langkah(isi, rujukan) {
    const d = SkemaIsiProker.parse(isi);
    return [{ metode: 'POST', url: '/api/proker', body: { ...d, departemen_id: rujukan.departemen_id } }];
  },
  tautanHasil: (id) => `/proker/${id}`,
};
