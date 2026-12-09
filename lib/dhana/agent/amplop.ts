import { z } from 'zod';

/**
 * Amplop JSON jawaban Dhana agent (ADR-080). Setiap balasan model WAJIB salah satu dari tiga jenis:
 * jawaban biasa, pertanyaan klarifikasi (kartu pilihan), atau draf aksi yang menunggu konfirmasi.
 * Aman dipakai di klien (tanpa impor server).
 */
export const SkemaButirTanya = z.object({
  id: z.string().min(1).max(40),
  tanya: z.string().min(3).max(300),
  tipe: z.enum(['satu', 'banyak', 'teks']),
  opsi: z.array(z.string().min(1).max(120)).max(8).default([]),
  boleh_lainnya: z.boolean().default(true),
});
export type ButirTanya = z.infer<typeof SkemaButirTanya>;

export const SkemaAmplop = z.discriminatedUnion('jenis', [
  z.object({ jenis: z.literal('jawaban'), teks: z.string().min(1).max(12_000) }),
  z.object({
    jenis: z.literal('pertanyaan'),
    pengantar: z.string().max(500).default(''),
    butir: z.array(SkemaButirTanya).min(1, 'Minimal satu pertanyaan.').max(4, 'Maksimal empat pertanyaan.'),
  }),
  z.object({
    jenis: z.literal('draf'),
    aksi: z.string().min(1).max(40),
    ringkasan: z.string().min(1).max(500),
    isi: z.record(z.string(), z.unknown()),
    rujukan: z.record(z.string(), z.string().nullable()).default({}),
  }),
]);
export type Amplop = z.infer<typeof SkemaAmplop>;

/** Buang pagar ``` lalu ambil objek `{…}` terluar sebelum diurai dan divalidasi. */
export function uraiAmplop(teks: string): { ok: true; amplop: Amplop } | { ok: false; galat: string } {
  const bersih = teks.replace(/```(?:json)?/gi, '').trim();
  const awal = bersih.indexOf('{');
  const akhir = bersih.lastIndexOf('}');
  if (awal < 0 || akhir <= awal) return { ok: false, galat: 'Balasan bukan objek JSON.' };
  let data: unknown;
  try {
    data = JSON.parse(bersih.slice(awal, akhir + 1));
  } catch (e) {
    return { ok: false, galat: `JSON rusak: ${e instanceof Error ? e.message : 'tidak bisa diurai'}` };
  }
  const p = SkemaAmplop.safeParse(data);
  if (!p.success) {
    const i = p.error.issues[0];
    return { ok: false, galat: i ? `${i.path.join('.') || 'amplop'}: ${i.message}` : 'Amplop tidak sah.' };
  }
  return { ok: true, amplop: p.data };
}
