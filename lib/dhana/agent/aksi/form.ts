import { z } from 'zod';

import type { AksiDhana } from '@/lib/dhana/agent/aksi';
import { KATEGORI, SkemaStruktur } from '@/lib/form/skema';

/**
 * Aksi `form.buat` (ADR-080): POST /api/form (DRAF) lalu PUT /api/form/{id} berisi pertanyaan.
 * Form tetap DRAF; pengguna membukanya sendiri dari editor.
 */

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Tulis ulang semua id struktur dengan `buatId` dan petakan rujukan `lanjut_ke`/`lompat_ke` ke id
 * bagian yang baru. AI boleh memberi id apa pun (atau tidak sama sekali); pilihan berupa teks polos
 * diubah menjadi `{id, label}`.
 */
export function tulisUlangId(struktur: unknown, idBagian: (i: number) => string, idPertanyaan: (i: number) => string): Obj {
  const bagian = arr(obj(struktur).bagian).map(obj);
  const idBaru = bagian.map((_, i) => idBagian(i));
  const peta = new Map<string, string>();
  bagian.forEach((b, i) => {
    if (typeof b.id === 'string') peta.set(b.id, idBaru[i]!);
    peta.set(idBaru[i]!, idBaru[i]!);
  });
  const tujuan = (t: unknown) => (t == null || t === '' ? null : t === 'KIRIM' ? 'KIRIM' : (peta.get(String(t)) ?? null));
  let nq = 0;
  return {
    bagian: bagian.map((b, bi) => ({
      ...b,
      id: idBaru[bi],
      lanjut_ke: tujuan(b.lanjut_ke),
      pertanyaan: arr(b.pertanyaan).map((q0) => {
        const q = obj(q0);
        const o = obj(q.opsi);
        const opsi: Obj = { ...o };
        if (Array.isArray(o.pilihan))
          opsi.pilihan = o.pilihan.map((x, i) => {
            const p = typeof x === 'string' ? { label: x } : obj(x);
            return { id: `o${i + 1}`, label: String(p.label ?? ''), ...(p.lompat_ke != null ? { lompat_ke: tujuan(p.lompat_ke) } : {}) };
          });
        for (const k of ['baris', 'kolom'] as const)
          if (Array.isArray(o[k])) opsi[k] = (o[k] as unknown[]).map((x, i) => ({ id: `${k[0]}${i + 1}`, label: String(typeof x === 'string' ? x : (obj(x).label ?? '')) }));
        return { ...q, id: idPertanyaan(nq++), opsi };
      }),
    })),
  };
}

const SkemaIsiForm = z.object({
  kategori: z.enum(KATEGORI),
  judul: z.string().trim().min(3).max(200),
  deskripsi: z.string().trim().max(5000).default(''),
  akses: z.enum(['PUBLIK', 'INTERNAL']).default('INTERNAL'),
  struktur: z.preprocess(
    (s) => tulisUlangId(s, (i) => `b${i + 1}`, (i) => `q${i + 1}`),
    SkemaStruktur,
  ),
});

export const aksiForm: AksiDhana = {
  kode: 'form.buat',
  label: 'Buat formulir',
  izin: 'form.create',
  petunjuk: [
    'Membuat formulir (pengganti Google Form) berstatus DRAF lengkap dengan pertanyaannya.',
    'Wewenang: form organisasi (tanpa acara) hanya dibuat Ketua, Wakil, Sekretaris Umum, atau Admin; pengurus lain hanya boleh membuat form untuk acara tempat ia menjadi panitia (pilih acaranya di rujukan). Bila pengguna bukan pimpinan dan daftar acaranya kosong, jangan buat draf: jelaskan bahwa form organisasi dibuat lewat Sekretaris Umum.',
    'kategori: PENDAFTARAN dan EVALUASI WAJIB terikat acara (isi rujukan kepanitiaan_id dengan nama acara); untuk pendaftaran kegiatan tanpa acara besar (mis. studi banding, pelatihan) pakai LAINNYA. OPEN_RECRUITMENT untuk oprec, PENDATAAN_PENGURUS untuk mendata pengurus.',
    'akses: INTERNAL bila hanya pengurus yang mengisi, PUBLIK bila peserta luar. Tipe pertanyaan: TEKS_SINGKAT, PARAGRAF, PILIHAN_GANDA, KOTAK_CENTANG, DROPDOWN, SKALA, TANGGAL, WAKTU, EMAIL, ANGKA, UNGGAH_BERKAS, KISI_PILIHAN, KISI_CENTANG.',
    'PILIHAN_GANDA/KOTAK_CENTANG/DROPDOWN wajib punya opsi.pilihan (daftar teks). Tandai wajib:true untuk isian penting (nama, NIM, kontak). Jangan memakai peran.',
  ].join(' '),
  skemaAi: SkemaIsiForm as unknown as z.ZodType<Record<string, unknown>>,
  rujukan: [{ medan: 'kepanitiaan_id', jenis: 'kepanitiaan', wajib: false }],
  langkah(isi, rujukan) {
    const d = SkemaIsiForm.parse(isi);
    return [
      {
        metode: 'POST',
        url: '/api/form',
        body: { kategori: d.kategori, kepanitiaan_id: rujukan.kepanitiaan_id ?? null, template_id: null, judul: d.judul, deskripsi: d.deskripsi },
      },
      {
        metode: 'PUT',
        url: '/api/form/{id}',
        body: {
          judul: d.judul,
          deskripsi: d.deskripsi,
          akses: d.akses,
          anonim: false,
          satu_respons: false,
          ditutup_pada: null,
          kuota: null,
          pesan_selesai: 'Terima kasih, jawaban Anda sudah tercatat.',
          struktur: tulisUlangId(d.struktur, () => crypto.randomUUID(), () => crypto.randomUUID()),
        },
      },
    ];
  },
  tautanHasil: (id) => `/form/${id}`,
};
