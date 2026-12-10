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

describe('aksi proker, kanban, kendala, gantt (ADR-080)', () => {
  const D = 'aaaaaaaa-0000-4000-8000-0000000000d1';
  const P = 'aaaaaaaa-0000-4000-8000-0000000000p1'.replace('p', 'a');
  const C = 'aaaaaaaa-0000-4000-8000-0000000000c1';

  it('proker.buat: body lolos SkemaProker; penanggung_jawab dibuang; 15-45 hari ditegakkan', async () => {
    const { SkemaProker } = await import('@/lib/proker/schema');
    const a = REGISTRI['proker.buat']!;
    const isi = a.skemaAi.parse({
      kategori: 'TERJADWAL',
      nama: 'Studi Banding UI',
      tujuan: 'Belajar tata kelola himpunan',
      penanggung_jawab: 'Budi',
      tanggal_mulai_persiapan: '2027-03-01',
      tanggal_hari_h_mulai: '2027-03-25',
      tanggal_hari_h_selesai: '2027-03-25',
    });
    expect('penanggung_jawab' in isi).toBe(false);
    const l = a.langkah(isi, { departemen_id: D });
    expect(l).toEqual([expect.objectContaining({ metode: 'POST', url: '/api/proker' })]);
    expect(SkemaProker.safeParse(l[0]!.body).success).toBe(true);
    expect(a.skemaAi.safeParse({ ...isi, tanggal_mulai_persiapan: '2027-03-20' }).success).toBe(false);
    expect(a.tautanHasil('X1')).toBe('/proker/X1');
  });

  it('kanban.buat: body lolos SkemaBuatKartu (strict) tanpa assignee', async () => {
    const { SkemaBuatKartu } = await import('@/components/kanban/schema');
    const a = REGISTRI['kanban.buat']!;
    const isi = a.skemaAi.parse({ judul: 'Desain poster', prioritas: 'TINGGI', deadline: '2027-01-10', assignee_id: 'x' });
    expect('assignee_id' in isi).toBe(false);
    const body = a.langkah(isi, { departemen_id: D, proker_id: null })[0]!.body as Record<string, unknown>;
    expect(SkemaBuatKartu.safeParse(body).success).toBe(true);
    expect(body.assignee_id).toBeNull();
  });

  it('kendala.buat: body lolos SkemaKendalaBaru + departemen_id', async () => {
    const { SkemaKendalaBaru } = await import('@/lib/kendala/skema');
    const a = REGISTRI['kendala.buat']!;
    const isi = a.skemaAi.parse({ judul: 'Sponsor belum membalas', deskripsi: 'Sudah dua minggu tanpa kabar.', prioritas: 'TINGGI' });
    const body = a.langkah(isi, { departemen_id: D, proker_id: P })[0]!.body as Record<string, unknown>;
    expect(SkemaKendalaBaru.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ departemen_id: D, proker_id: P, assignee_id: null });
    expect(a.tautanHasil('K1')).toBe('/departemen/kendala/K1');
  });

  it('gantt.task: grup dulu lalu task-task dengan group_id {id}; URL memakai chart', async () => {
    const { SkemaGrupBaru, SkemaTaskBaru } = await import('@/lib/gantt/skema');
    const a = REGISTRI['gantt.task']!;
    const isi = a.skemaAi.parse({
      grup: 'Persiapan seminar',
      tasks: [
        { nama: 'Cari pembicara', tanggal_mulai: '2027-01-01', tanggal_selesai: '2027-01-07' },
        { nama: 'Publikasi', tanggal_mulai: '2027-01-08', tanggal_selesai: '2027-01-15', is_milestone: true },
      ],
    });
    const l = a.langkah(isi, { chartId: C });
    expect(l).toHaveLength(3);
    expect(l.every((x) => x.url === `/api/gantt/${C}`)).toBe(true);
    expect(l[0]!.body).toMatchObject({ jenis: 'grup' });
    expect(SkemaGrupBaru.safeParse((l[0]!.body as { data: unknown }).data).success).toBe(true);
    const t = (l[1]!.body as { jenis: string; data: Record<string, unknown> });
    expect(t.jenis).toBe('task');
    expect(t.data.group_id).toBe('{id}');
    expect(SkemaTaskBaru.safeParse({ ...t.data, group_id: C }).success).toBe(true);
    expect(a.skemaAi.safeParse({ grup: 'x', tasks: [{ nama: 'a', tanggal_mulai: '2027-01-09', tanggal_selesai: '2027-01-01' }] }).success).toBe(false);
    expect(a.tautanHasil('G1', { chartId: C })).toBe(`/gantt/${C}`);
  });

  it('hak: ANGGOTA dapat kanban & kendala, bukan proker; BPH tidak dapat apa pun', () => {
    const anggota = aksiUntuk(['ANGGOTA']).map((a) => a.kode);
    expect(anggota).toEqual(expect.arrayContaining(['kanban.buat', 'kendala.buat']));
    expect(anggota).not.toContain('proker.buat');
    expect(aksiUntuk(['KADEPT']).map((a) => a.kode)).toEqual(expect.arrayContaining(['proker.buat', 'gantt.task']));
    expect(aksiUntuk(['BPH'])).toEqual([]);
  });
});

describe('aksi notulensi, lomba, surat, ruangan (ADR-080)', () => {
  const D = 'aaaaaaaa-0000-4000-8000-0000000000d1';
  const R = 'aaaaaaaa-0000-4000-8000-0000000000e1';

  it('notulensi.buat: body lolos SkemaBuatNotulensi; tanpa kehadiran/orang; konten ProseMirror', async () => {
    const { SkemaBuatNotulensi } = await import('@/lib/notulensi/skema');
    const a = REGISTRI['notulensi.buat']!;
    const isi = a.skemaAi.parse({
      judul: 'Rapat koordinasi Makrab',
      tanggal: '2027-02-01',
      waktu_mulai: '19:00',
      waktu_selesai: '21:00',
      tempat: 'Sekre HMIF',
      ringkasan: 'Membahas rundown.\n\nMembahas konsumsi.',
      keputusan: ['Makrab tanggal 20 Maret'],
      action_items: [{ tugas: 'Survei villa', deadline: '2027-02-10' }],
      pemimpin_id: 'Budi',
      kehadiran: [{ user_id: 'x', status: 'HADIR' }],
    });
    expect('pemimpin_id' in isi || 'kehadiran' in isi).toBe(false);
    const body = a.langkah(isi, { departemen_id: D })[0]!.body as Record<string, unknown>;
    const p = SkemaBuatNotulensi.safeParse(body);
    expect(p.success).toBe(true);
    expect(body).toMatchObject({ departemen_id: D, kehadiran: [], pemimpin_id: null, notulis_id: null });
    expect((body.konten as { type: string; content: unknown[] }).content).toHaveLength(2);
    expect((body.action_items as { pic_id: unknown }[])[0]!.pic_id).toBeNull();
    expect(a.tautanHasil('N1')).toBe('/sekretariat/notulensi/N1');
  });

  // Modul server lomba memuat ExcelJS + klien DB; impor dingin bisa lewat dari batas bawaan 15 detik.
  it('lomba.buat: body lolos SkemaLomba', { timeout: 60_000 }, async () => {
    const { SkemaLomba } = await import('@/lib/departemen/lomba');
    const a = REGISTRI['lomba.buat']!;
    const isi = a.skemaAi.parse({ jenis: 'AKADEMIK', nama: 'Gemastik 2027', penyelenggara: 'Puspresnas', tenggat: '2027-06-30', tautan: 'https://gemastik.kemdikbud.go.id' });
    expect(SkemaLomba.safeParse(a.langkah(isi, {})[0]!.body).success).toBe(true);
    const detail = a.skemaAi.parse({ ...isi, hadiah: 'Rp10 juta', format: 'ONLINE', buka_daftar: '2027-03-01', tautan_panduan: 'https://contoh.id/panduan.pdf' });
    const body = a.langkah(detail, {})[0]!.body as Record<string, unknown>;
    expect(body).toMatchObject({ hadiah: 'Rp10 juta', format: 'ONLINE', buka_daftar: '2027-03-01' });
    expect(SkemaLomba.safeParse(body).success).toBe(true);
  });

  it('surat.draf: body lolos SkemaDraftSurat; isi jadi HTML aman; jenis sensitif ditolak', async () => {
    const { SkemaDraftSurat } = await import('@/lib/surat/field-schemas');
    const a = REGISTRI['surat.draf']!;
    const isi = a.skemaAi.parse({ jenis: 'PENGAJUAN', perihal: 'Permohonan dana', tujuan_nama: 'Dekan FT', isi_surat: 'Paragraf <satu>.\n\nParagraf dua.' });
    const body = a.langkah(isi, {})[0]!.body as Record<string, unknown>;
    expect(SkemaDraftSurat.safeParse(body).success).toBe(true);
    expect(body.isi_surat).toBe('<p>Paragraf &lt;satu&gt;.</p><p>Paragraf dua.</p>');
    expect(a.skemaAi.safeParse({ ...isi, jenis: 'KETERANGAN_AKTIF' }).success).toBe(false);
    expect(a.skemaAi.safeParse({ ...isi, jenis: 'PERINGATAN' }).success).toBe(false);
    expect(a.tautanHasil('S1')).toBe('/surat/baru?id=S1');
  });

  it('ruangan.booking: body lolos SkemaBooking dengan ruangan dari rujukan', async () => {
    const { SkemaBooking } = await import('@/lib/ruangan/skema');
    const a = REGISTRI['ruangan.booking']!;
    const isi = a.skemaAi.parse({ kegiatan: 'Rapat besar', tanggal: '2027-02-02', waktu_mulai: '13:00', waktu_selesai: '15:00', jumlah_peserta: 40 });
    expect(SkemaBooking.safeParse(a.langkah(isi, { ruangan_id: R })[0]!.body).success).toBe(true);
    expect(a.rujukan).toEqual([{ medan: 'ruangan_id', jenis: 'ruangan', wajib: true }]);
  });

  it('hak: ANGGOTA tanpa surat/ruangan; SEKUM punya keduanya; lomba hanya untuk pengurus departemen', () => {
    const anggota = aksiUntuk(['ANGGOTA']).map((a) => a.kode);
    expect(anggota).not.toContain('surat.draf');
    expect(anggota).not.toContain('ruangan.booking');
    expect(anggota).not.toContain('lomba.buat');
    expect(aksiUntuk(['ANGGOTA'], ['MIKAT']).map((a) => a.kode)).toContain('lomba.buat');
    expect(aksiUntuk(['KADEPT'], ['INT']).map((a) => a.kode)).toContain('lomba.buat');
    expect(aksiUntuk(['ANGGOTA'], ['KOMINFO']).map((a) => a.kode)).not.toContain('lomba.buat');
    const sekum = aksiUntuk(['SEKUM']).map((a) => a.kode);
    expect(sekum).toEqual(expect.arrayContaining(['surat.draf', 'ruangan.booking', 'notulensi.buat']));
    expect(sekum).not.toContain('lomba.buat');
    expect(aksiUntuk(['BPH'])).toEqual([]);
  });
});

describe('tautan hasil lomba mengikuti jenis', () => {
  it('AKADEMIK → Internal, NON_AKADEMIK → Minat Bakat', () => {
    const a = REGISTRI['lomba.buat']!;
    expect(a.tautanHasil('L1', {}, { jenis: 'AKADEMIK' })).toBe('/ruang/internal?tab=lomba');
    expect(a.tautanHasil('L1', {}, { jenis: 'NON_AKADEMIK' })).toBe('/ruang/minat-bakat?tab=lomba');
  });
});
