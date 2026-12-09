/**
 * Skema kontak darurat (ADR-079) — aman untuk klien dan skrip (tanpa database).
 */

import { z } from 'zod';

export interface KontakDarurat {
  nomor: string;
  /** Nomor kedua (mis. ayah dan ibu); `null` bila hanya satu. */
  nomor_2: string | null;
  nama_hubungan: string;
}

/**
 * Nomor telepon Indonesia ke bentuk baku `08…`: "+62 812-3456-7890", "62812…", "812…" → "0812…".
 * Nomor luar negeri (+ selain 62) disimpan `+<digit>`. Mengembalikan null bila bukan nomor telepon.
 */
export function normalkanNomor(mentah: string): string | null {
  const t = (mentah ?? '').trim();
  const plus = t.startsWith('+');
  let d = t.replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('62')) d = `0${d.slice(2)}`;
  else if (d.startsWith('8')) d = `0${d}`;
  else if (plus) return d.length >= 7 && d.length <= 15 ? `+${d}` : null;
  if (!d.startsWith('0')) return null;
  return d.length >= 9 && d.length <= 15 ? d : null;
}

/**
 * Isian berisi satu atau dua nomor ("0812… - 0813…", "0812…, 0813…", "1). +62… ; 2). +62…",
 * "(0812…) (0813…)", "0812… / 0813…") → nomor baku, paling banyak dua. Tanda hubung DI DALAM nomor
 * ("0812-3456-7890") bukan pemisah; pemisah hanya tanda hubung berspasi.
 */
export function pisahNomor(mentah: string): string[] {
  const potong = (mentah ?? '')
    .split(/\s*(?:[,;/]|\s-\s|\)\s*\(|\s{2,})\s*/)
    .map((x) => x.replace(/^\s*\d\)\.?\s*/, '').replace(/^[(\s]+|[)\s]+$/g, ''))
    .map(normalkanNomor)
    .filter((x): x is string => x !== null);
  return [...new Set(potong)].slice(0, 2);
}

const nomorWajib = z.string({ error: 'Nomor darurat wajib diisi.' }).transform((v, ctx) => {
  const n = normalkanNomor(v);
  if (!n) {
    ctx.addIssue({ code: 'custom', message: 'Nomor darurat tidak valid (contoh: 0812-3456-7890).' });
    return z.NEVER;
  }
  return n;
});

export const SkemaKontakDarurat = z.object({
  nomor: nomorWajib,
  nomor_2: z
    .string()
    .nullish()
    .transform((v, ctx) => {
      if (!v || !v.trim()) return null;
      const n = normalkanNomor(v);
      if (!n) {
        ctx.addIssue({ code: 'custom', message: 'Nomor darurat kedua tidak valid.' });
        return z.NEVER;
      }
      return n;
    }),
  nama_hubungan: z
    .string({ error: 'Nama dan hubungan kontak darurat wajib diisi.' })
    .trim()
    .min(2, 'Isi nama dan hubungan, mis. "Siti Aminah - Ibu".')
    .max(150, 'Nama dan hubungan maksimal 150 karakter.'),
});
