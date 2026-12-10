import { describe, expect, it } from 'vitest';

import { isianNotulensiDari, type HasilRapatData } from '../notulensi';

const hasil: HasilRapatData = {
  rapat: {
    kode: 'hmf-abcd-ef',
    judul: 'Rapat Koordinasi',
    status: 'SELESAI',
    mulai_pada: '2026-12-10T02:05:00Z',
    selesai_pada: '2026-12-10T03:40:00Z',
    departemen_id: null,
    pernah_catat: true,
  },
  kehadiran: [
    { user_id: 'u1', nama: 'Budi Santoso', detik_hadir: 3000 },
    { user_id: 'u2', nama: 'Rina', detik_hadir: 1200 },
  ],
  tamu: ['Pak Andi'],
  transkrip: [],
  chat: [],
  voting: [{ pertanyaan: 'Setuju?', opsi: ['Ya', 'Tidak'], jumlah: [5, 1] }],
  ringkasan: {
    ringkasan: 'Rapat membahas acara.',
    keputusan: ['Acara jadi'],
    action_items: [
      { tugas: 'Siapkan proposal', pic_nama: 'budi  santoso', deadline: '2026-12-20' },
      { tugas: 'Hubungi sponsor', pic_nama: 'Siti', deadline: null },
    ],
  },
  tak_tercatat: [],
};
const pengurus = [
  { id: 'u1', nama: 'Budi Santoso' },
  { id: 'u2', nama: 'Rina' },
];

describe('isianNotulensiDari', () => {
  const isi = isianNotulensiDari(hasil, pengurus);

  it('judul, tanggal & jam Asia/Jakarta, tempat rapat daring', () => {
    expect(isi).toMatchObject({
      judul: 'Rapat Koordinasi',
      tanggal: '2026-12-10',
      waktu_mulai: '09:05',
      waktu_selesai: '10:40',
      tempat: 'Rapat daring HMIF Center',
      departemen_id: null,
      keputusan: ['Acara jadi'],
    });
  });

  it('PIC dicocokkan tanpa beda huruf/spasi; tak dikenal → pic_id null & nama di tugas', () => {
    expect(isi.action_items).toEqual([
      { tugas: 'Siapkan proposal', pic_id: 'u1', pic_nama: 'Budi Santoso', deadline: '2026-12-20' },
      { tugas: 'Hubungi sponsor (PIC: Siti)', pic_id: null, pic_nama: null, deadline: null },
    ]);
  });

  it('kehadiran hanya pengurus; tamu, ringkasan, dan voting masuk konten', () => {
    expect(isi.kehadiran).toEqual([
      { user_id: 'u1', status: 'HADIR' },
      { user_id: 'u2', status: 'HADIR' },
    ]);
    const teks = JSON.stringify(isi.konten);
    expect(teks).toContain('Pak Andi');
    expect(teks).toContain('Rapat membahas acara.');
    expect(teks).toContain('Setuju?: Ya — 5, Tidak — 1');
  });

  it('tanpa ringkasan: konten tetap ada, keputusan & tugas kosong', () => {
    const t = isianNotulensiDari({ ...hasil, ringkasan: null }, pengurus);
    expect(t.keputusan).toEqual([]);
    expect(t.action_items).toEqual([]);
    expect(JSON.stringify(t.konten)).toContain('Belum ada ringkasan otomatis');
  });
});
