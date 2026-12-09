import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';

/**
 * Aksi `surat.draf` (ADR-080): POST /api/surat menyimpan DRAF saja (simpanDraft). Dhana tidak
 * pernah mengajukan surat; penandatangan, lampiran, dan isian khusus dilengkapi pengguna di
 * editor. Jenis yang menyangkut data pribadi atau sanksi (Keterangan Aktif, Aspirasi, Peringatan,
 * Keputusan, Piagam) tidak tersedia.
 */
export const JENIS_SURAT_DHANA = [
  'PENGAJUAN',
  'UNDANGAN_PEMATERI',
  'UNDANGAN_SAMBUTAN',
  'PEMINJAMAN_BARANG',
  'PEMINJAMAN_RUANGAN',
  'KERJA_SAMA',
] as const;

const SkemaIsiSurat = z.object({
  jenis: z.enum(JENIS_SURAT_DHANA),
  perihal: z.string().trim().min(1).max(300),
  tujuan_nama: z.string().trim().max(200).optional(),
  tujuan_alamat: z.string().trim().max(150).optional(),
  isi_surat: z.string().trim().max(20_000).optional(),
});

const escape = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Teks biasa → HTML editor surat: satu <p> per paragraf, isi di-escape. */
export function keHtml(teks: string): string {
  return teks
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((p) => `<p>${escape(p)}</p>`)
    .join('');
}

export const aksiSurat: AksiDhana = {
  kode: 'surat.draf',
  label: 'Buat draf surat',
  izin: 'surat.create',
  petunjuk:
    'Membuat DRAF surat (tidak diajukan). jenis: PENGAJUAN (isi_surat dipakai), UNDANGAN_PEMATERI, UNDANGAN_SAMBUTAN, PEMINJAMAN_BARANG, PEMINJAMAN_RUANGAN, KERJA_SAMA (isian khusus dilengkapi di editor). perihal singkat; tujuan_nama = jabatan/instansi tujuan (mis. "Dekan Fakultas Teknik"), bukan nama orang kecuali pengguna menyebutnya. isi_surat berupa paragraf formal dipisah baris kosong. Surat keterangan aktif, aspirasi, peringatan, keputusan, dan piagam TIDAK dibuat Dhana.',
  skemaAi: SkemaIsiSurat as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [],
  langkah(isi) {
    const d = SkemaIsiSurat.parse(isi);
    return [
      {
        metode: 'POST',
        url: '/api/surat',
        body: {
          jenis: d.jenis,
          perihal: d.perihal,
          ...(d.tujuan_nama ? { tujuan_nama: d.tujuan_nama } : {}),
          ...(d.tujuan_alamat ? { tujuan_alamat: d.tujuan_alamat } : {}),
          ...(d.jenis === 'PENGAJUAN' && d.isi_surat ? { isi_surat: keHtml(d.isi_surat) } : {}),
        },
      },
    ];
  },
  tautanHasil: (id) => `/surat/baru?id=${encodeURIComponent(id)}`,
};
