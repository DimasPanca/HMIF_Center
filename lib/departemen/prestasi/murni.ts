/**
 * Pendataan prestasi (ADR-077). Modul MURNI (aman diimpor komponen klien dan tes): skema isian, label,
 * dan pengurai tabel impor Excel. Data pribadi; tidak pernah dikirim ke AI.
 */

import { z } from 'zod';

export const TINGKAT_PRESTASI = ['INTERNASIONAL', 'NASIONAL', 'UNIVERSITAS'] as const;
export type TingkatPrestasi = (typeof TINGKAT_PRESTASI)[number];
export const LABEL_TINGKAT: Record<TingkatPrestasi, string> = {
  INTERNASIONAL: 'Internasional',
  NASIONAL: 'Nasional',
  UNIVERSITAS: 'Universitas',
};

export const STATUS_DESAIN = ['BELUM', 'DIKERJAKAN', 'SELESAI'] as const;
export type StatusDesain = (typeof STATUS_DESAIN)[number];
export const LABEL_STATUS_DESAIN: Record<StatusDesain, string> = {
  BELUM: 'Belum dikerjakan',
  DIKERJAKAN: 'Dikerjakan',
  SELESAI: 'Sudah dikerjakan',
};

const teks = (maks: number) => z.string().trim().max(maks).default('');

/** Satu skema untuk form publik, sunting Internal, dan impor Excel (K-04). */
export const SkemaPrestasi = z.object({
  nama: z.string().trim().min(2, 'Isi nama lengkap.').max(200),
  nim: z
    .string()
    .trim()
    .regex(/^\d{8,12}$/, 'NIM berupa 8–12 digit angka.'),
  jurusan: z.string().trim().min(2, 'Isi jurusan.').max(100),
  tingkat: z.enum(TINGKAT_PRESTASI, { error: 'Pilih tingkat prestasi.' }),
  nama_prestasi: z.string().trim().min(2, 'Isi nama prestasi, mis. Juara 1 UI/UX Design.').max(300),
  nama_kegiatan: z.string().trim().min(2, 'Isi nama kegiatan/lomba.').max(300),
  penyelenggara: z.string().trim().min(2, 'Isi penyelenggara.').max(300),
  peringkat: teks(100),
  pembimbing: teks(200),
  url_penyelenggara: z
    .string()
    .trim()
    .max(500)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^https?:\/\//i.test(v), 'Tautan laman penyelenggara diawali https://.'),
  tema: teks(300),
  // Boleh kosong untuk impor data lama; form publik mewajibkannya (SkemaKirimPrestasi).
  kontak: z
    .string()
    .trim()
    .max(30)
    .default('')
    .refine((v) => v === '' || /^[0-9+\-\s]{8,20}$/.test(v), 'Nomor telepon/WhatsApp tidak valid.'),
});
export type IsianPrestasi = z.infer<typeof SkemaPrestasi>;

/** Form publik: nomor WhatsApp wajib supaya Kominfo bisa menghubungi untuk desain apresiasi. */
export const SkemaKirimPrestasi = SkemaPrestasi.refine((d) => d.kontak !== '', {
  message: 'Isi nomor telepon/WhatsApp yang aktif.',
  path: ['kontak'],
});

/** Kolom ekspor/impor Excel, sesuai urutan form. `kunci` dipakai juga sebagai pencocok judul. */
export const KOLOM_EXCEL: readonly { judul: string; kunci: keyof IsianPrestasi; lebar: number; cocok: string[] }[] = [
  { judul: 'NAMA', kunci: 'nama', lebar: 26, cocok: ['nama', 'namalengkap', 'namamahasiswa'] },
  { judul: 'NIM', kunci: 'nim', lebar: 14, cocok: ['nim', 'npm'] },
  { judul: 'JURUSAN', kunci: 'jurusan', lebar: 18, cocok: ['jurusan', 'prodi', 'programstudi'] },
  { judul: 'TINGKAT PRESTASI', kunci: 'tingkat', lebar: 16, cocok: ['tingkat', 'tingkatprestasi', 'level'] },
  { judul: 'NAMA PRESTASI', kunci: 'nama_prestasi', lebar: 30, cocok: ['namaprestasi', 'prestasi', 'capaian'] },
  { judul: 'NAMA KEGIATAN', kunci: 'nama_kegiatan', lebar: 30, cocok: ['namakegiatan', 'kegiatan', 'namalomba', 'lomba'] },
  { judul: 'PENYELENGGARA', kunci: 'penyelenggara', lebar: 26, cocok: ['penyelenggara'] },
  { judul: 'PERINGKAT', kunci: 'peringkat', lebar: 14, cocok: ['peringkat', 'juara'] },
  { judul: 'DOSEN PEMBIMBING', kunci: 'pembimbing', lebar: 24, cocok: ['dosenpembimbing', 'dosenpendamping', 'pembimbing', 'dosenpembimbingdosenpendamping'] },
  { judul: 'URL PENYELENGGARA', kunci: 'url_penyelenggara', lebar: 30, cocok: ['url', 'urlpenyelenggara', 'urllamanpenyelenggarakegiatanwebmedsos', 'laman', 'tautan'] },
  { judul: 'TEMA', kunci: 'tema', lebar: 24, cocok: ['tema'] },
  { judul: 'NO TLP/WA', kunci: 'kontak', lebar: 16, cocok: ['notlpwa', 'notelp', 'nowa', 'kontak', 'telepon', 'whatsapp', 'nohp'] },
];

export const normalJudul = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** "Nasional", "nasional", "NASIONAL" → NASIONAL; "Univ"/"Kampus" → UNIVERSITAS. */
export function tingkatDari(teks: string): TingkatPrestasi | null {
  const t = normalJudul(teks);
  if (t.startsWith('inter')) return 'INTERNASIONAL';
  if (t.startsWith('nasional') || t === 'national') return 'NASIONAL';
  if (t.startsWith('univ') || t.startsWith('kampus') || t.startsWith('fakultas')) return 'UNIVERSITAS';
  return null;
}

export interface BarisImpor {
  baris: number;
  isian: IsianPrestasi;
}

/**
 * Tabel (baris pertama = judul kolom, dicari di 10 baris teratas) → isian sah + baris yang dilewati
 * beserta alasannya. Judul dicocokkan longgar (huruf kecil, tanpa spasi/tanda baca).
 */
export function uraiTabelPrestasi(sel: string[][]): { sah: BarisImpor[]; dilewati: { baris: number; alasan: string }[] } {
  let judul = -1;
  let peta: Partial<Record<keyof IsianPrestasi, number>> = {};
  for (let r = 0; r < Math.min(sel.length, 10) && judul < 0; r++) {
    const normal = (sel[r] ?? []).map((s) => normalJudul(s ?? ''));
    const p: Partial<Record<keyof IsianPrestasi, number>> = {};
    for (const k of KOLOM_EXCEL) {
      const i = normal.findIndex((s) => s && k.cocok.includes(s));
      if (i >= 0) p[k.kunci] = i;
    }
    if (p.nim !== undefined && p.nama !== undefined && p.nama_prestasi !== undefined) {
      judul = r;
      peta = p;
    }
  }
  if (judul < 0)
    return { sah: [], dilewati: [{ baris: 1, alasan: 'Kolom NAMA, NIM, dan NAMA PRESTASI tidak ditemukan.' }] };

  const sah: BarisImpor[] = [];
  const dilewati: { baris: number; alasan: string }[] = [];
  for (let r = judul + 1; r < sel.length; r++) {
    const baris = sel[r] ?? [];
    if (baris.every((s) => !String(s ?? '').trim())) continue;
    const ambil = (k: keyof IsianPrestasi) => (peta[k] === undefined ? '' : String(baris[peta[k]!] ?? '').trim());
    const tingkat = tingkatDari(ambil('tingkat'));
    const p = SkemaPrestasi.safeParse({
      nama: ambil('nama'),
      nim: ambil('nim').replace(/\D/g, ''),
      jurusan: ambil('jurusan') || 'Informatika',
      tingkat: tingkat ?? undefined,
      nama_prestasi: ambil('nama_prestasi'),
      nama_kegiatan: ambil('nama_kegiatan') || ambil('nama_prestasi'),
      penyelenggara: ambil('penyelenggara') || 'Tidak tercatat',
      peringkat: ambil('peringkat'),
      pembimbing: ambil('pembimbing'),
      url_penyelenggara: ambil('url_penyelenggara'),
      tema: ambil('tema'),
      kontak: ambil('kontak'),
    });
    if (p.success) sah.push({ baris: r + 1, isian: p.data });
    else dilewati.push({ baris: r + 1, alasan: p.error.issues[0]?.message ?? 'Isian tidak valid.' });
  }
  return { sah, dilewati };
}
