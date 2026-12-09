import { describe, expect, it } from 'vitest';

import { aksiUntuk, petakanRujukan, REGISTRI } from '@/lib/dhana/agent/aksi';
import { SkemaBuatForm, SkemaSimpanForm, SkemaStruktur } from '@/lib/form/skema';

const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Bentuk isi yang lazim dari AI: id bebas, pilihan berupa teks, lompat antar-bagian. */
const isiAi = {
  kategori: 'LAINNYA',
  judul: 'Pendaftaran Studi Banding',
  deskripsi: 'Daftar studi banding ke UI.',
  struktur: {
    bagian: [
      {
        id: 'bagian satu',
        judul: 'Data diri',
        lanjut_ke: null,
        pertanyaan: [
          { id: 'nama', tipe: 'TEKS_SINGKAT', judul: 'Nama lengkap', wajib: true },
          { id: 'ikut', tipe: 'PILIHAN_GANDA', judul: 'Bawa kendaraan?', opsi: { pilihan: [{ label: 'Ya', lompat_ke: 'bagian dua' }, 'Tidak'] } },
        ],
      },
      { id: 'bagian dua', judul: 'Kendaraan', lanjut_ke: 'KIRIM', pertanyaan: [{ id: 'plat', tipe: 'TEKS_SINGKAT', judul: 'Nomor plat' }] },
    ],
  },
};

describe('registri aksi Dhana (ADR-080)', () => {
  it('aksiUntuk menyaring dengan can()', () => {
    expect(aksiUntuk(['ANGGOTA']).map((a) => a.kode)).toContain('form.buat');
    expect(aksiUntuk(['BPH']).map((a) => a.kode)).not.toContain('form.buat');
  });

  it('REGISTRI tidak pernah memuat aksi terlarang', () => {
    for (const k of Object.keys(REGISTRI)) expect(k).not.toMatch(/^(rab|lpj|nota|tor|proposal|user|pengurus|periode|backup|audit)/);
  });

  it('rujukan karangan AI menjadi null', () => {
    const opsi = { kepanitiaan: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', nama: 'Makrab 2026' }] };
    const a = REGISTRI['form.buat']!;
    expect(petakanRujukan({ kepanitiaan_id: ' makrab  2026' }, a, opsi as never)).toEqual({ kepanitiaan_id: 'aaaaaaaa-0000-4000-8000-000000000001' });
    expect(petakanRujukan({ kepanitiaan_id: 'Acara Fiktif' }, a, opsi as never)).toEqual({ kepanitiaan_id: null });
    expect(petakanRujukan({ kepanitiaan_id: 'aaaaaaaa-0000-4000-8000-000000000001' }, a, opsi as never)).toEqual({ kepanitiaan_id: null });
    expect(petakanRujukan({}, a, opsi as never)).toEqual({ kepanitiaan_id: null });
  });

  it('skemaAi form menerima id bebas dan pilihan berupa teks', () => {
    const p = REGISTRI['form.buat']!.skemaAi.safeParse(isiAi);
    expect(p.success).toBe(true);
  });

  it('langkah form.buat lolos skema asli route; id menjadi UUID dan lompatan tetap sah', () => {
    const a = REGISTRI['form.buat']!;
    const isi = a.skemaAi.parse(isiAi);
    const l = a.langkah(isi, { kepanitiaan_id: null });
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ metode: 'POST', url: '/api/form' });
    expect(SkemaBuatForm.safeParse(l[0]!.body).success).toBe(true);
    expect(l[1]).toMatchObject({ metode: 'PUT', url: '/api/form/{id}' });
    const simpan = SkemaSimpanForm.safeParse(l[1]!.body);
    expect(simpan.success).toBe(true);
    const s = SkemaStruktur.parse((l[1]!.body as { struktur: unknown }).struktur);
    expect(s.bagian.every((b) => POLA_UUID.test(b.id) && b.pertanyaan.every((q) => POLA_UUID.test(q.id)))).toBe(true);
    expect(s.bagian[0]!.pertanyaan[1]!.opsi.pilihan![0]!.lompat_ke).toBe(s.bagian[1]!.id);
    expect(s.bagian[1]!.lanjut_ke).toBe('KIRIM');
    expect(a.tautanHasil('x')).toBe('/form/x');
  });
});

describe('skema AI bisa dijadikan JSON Schema', () => {
  it('semua aksi di REGISTRI lolos z.toJSONSchema', async () => {
    const { z } = await import('zod');
    for (const a of Object.values(REGISTRI)) expect(() => z.toJSONSchema(a!.skemaAi)).not.toThrow();
  });
});
