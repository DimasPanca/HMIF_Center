import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';

/**
 * Aksi `lomba.buat` (ADR-080): POST /api/lomba. Hak tulis lomba bukan izin peran melainkan
 * keanggotaan departemen (bolehTulisLomba): AKADEMIK = Internal/RnD, NON_AKADEMIK = Minat Bakat.
 * Skema disalin dari lib/departemen/lomba.ts karena modul itu server-only; tes memastikan body
 * tetap lolos SkemaLomba asli.
 */
const SkemaIsiLomba = z.object({
  jenis: z.enum(['AKADEMIK', 'NON_AKADEMIK']),
  nama: z.string().trim().min(3).max(300),
  kategori: z.enum(['Internasional', 'Nasional', 'Regional', 'Lokal']).default('Nasional'),
  bidang: z.string().trim().max(200).default(''),
  penyelenggara: z.string().trim().max(300).default(''),
  keterangan: z.string().trim().max(3000).default(''),
  tenggat: z.iso.date().optional(),
  tenggat_teks: z.string().trim().max(200).default(''),
  tautan: z.string().trim().min(1).max(1000),
  catatan: z.string().trim().max(2000).default(''),
  buka_daftar: z.iso.date().optional(),
  pelaksanaan: z.iso.date().optional(),
  pelaksanaan_teks: z.string().trim().max(200).default(''),
  biaya: z.string().trim().max(200).default(''),
  hadiah: z.string().trim().max(500).default(''),
  format: z.enum(['ONLINE', 'OFFLINE', 'HIBRIDA']).optional(),
  lokasi: z.string().trim().max(200).default(''),
  sasaran: z.string().trim().max(300).default(''),
  tema: z.string().trim().max(300).default(''),
  tautan_panduan: z.string().trim().max(1000).default(''),
  edisi: z.string().trim().max(50).default(''),
});

export const aksiLomba: AksiDhana = {
  kode: 'lomba.buat',
  label: 'Tambah info lomba',
  izin: 'departemen.read',
  syarat: (kodeDept) => kodeDept.some((k) => k === 'INT' || k === 'RND' || k === 'MIKAT'),
  petunjuk:
    'Menambah info lomba ke daftar lomba departemen. jenis AKADEMIK (hanya pengurus Internal/RnD) atau NON_AKADEMIK (hanya Minat Bakat). kategori Internasional|Nasional|Regional|Lokal. tautan = link pendaftaran/info resmi (WAJIB, jangan mengarang; tanyakan bila tidak ada). tenggat YYYY-MM-DD bila jelas, atau tenggat_teks bila samar ("akhir Juni"). Opsional bila disebut: buka_daftar & pelaksanaan (YYYY-MM-DD), biaya, hadiah, format ONLINE|OFFLINE|HIBRIDA, lokasi, sasaran, tema, tautan_panduan, edisi.',
  skemaAi: SkemaIsiLomba as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [],
  langkah(isi) {
    const d = SkemaIsiLomba.parse(isi);
    return [{ metode: 'POST', url: '/api/lomba', body: { ...d, tenggat: d.tenggat ?? '', buka_daftar: d.buka_daftar ?? '', pelaksanaan: d.pelaksanaan ?? '', format: d.format ?? '' } }];
  },
  tautanHasil: (_id, _r, isi) => (isi?.jenis === 'NON_AKADEMIK' ? '/ruang/minat-bakat?tab=lomba' : '/ruang/internal?tab=lomba'),
};
