/**
 * notulensi — mengubah hasil Rapat Daring menjadi isian awal form notulensi (ADR-084). Modul murni.
 * Kehadiran hanya pengurus; tamu, ringkasan, dan hasil voting masuk konten supaya bisa disunting notulis.
 */
import type { JSONContent } from '@tiptap/react';

import type { BarisTranskrip, RingkasanRapat } from './ringkas';

export const TEMPAT_RAPAT_DARING = 'Rapat daring HMIF Center';

export interface HasilRapatData {
  rapat: {
    kode: string;
    judul: string;
    status: 'AKTIF' | 'SELESAI';
    mulai_pada: string;
    selesai_pada: string | null;
    departemen_id: string | null;
    pernah_catat: boolean;
  };
  kehadiran: Array<{ user_id: string; nama: string; detik_hadir: number }>;
  tamu: string[];
  transkrip: BarisTranskrip[];
  chat: Array<{ nama: string; isi: string; dibuat_pada: string }>;
  voting: Array<{ pertanyaan: string; opsi: string[]; jumlah: number[] }>;
  ringkasan: RingkasanRapat | null;
  /** Peserta yang ucapannya tidak tercatat (peramban tidak mendukung pengenalan suara). */
  tak_tercatat: string[];
}

export interface IsianNotulensi {
  judul: string;
  tanggal: string;
  waktu_mulai: string;
  waktu_selesai: string;
  tempat: string;
  departemen_id: string | null;
  konten: JSONContent;
  keputusan: string[];
  kehadiran: Array<{ user_id: string; status: 'HADIR' }>;
  action_items: Array<{ tugas: string; pic_id: string | null; pic_nama: string | null; deadline: string | null }>;
}

const bagianWaktu = (iso: string) => {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const v = (t: string) => f.find((x) => x.type === t)?.value ?? '';
  return { tanggal: `${v('year')}-${v('month')}-${v('day')}`, jam: `${v('hour')}:${v('minute')}` };
};

const normal = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

const paragraf = (teks: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text: teks }] });
const judul = (teks: string): JSONContent => ({ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: teks }] });
const daftar = (butir: string[]): JSONContent => ({
  type: 'bulletList',
  content: butir.map((b) => ({ type: 'listItem', content: [paragraf(b)] })),
});

export function isianNotulensiDari(hasil: HasilRapatData, pengurus: Array<{ id: string; nama: string }>): IsianNotulensi {
  const mulai = bagianWaktu(hasil.rapat.mulai_pada);
  const selesai = hasil.rapat.selesai_pada ? bagianWaktu(hasil.rapat.selesai_pada).jam : '';
  const peta = new Map(pengurus.map((p) => [normal(p.nama), p]));
  const r = hasil.ringkasan;

  const konten: JSONContent[] = [judul('Ringkasan'), paragraf(r?.ringkasan ?? 'Belum ada ringkasan otomatis. Tulis ringkasan rapat di sini.')];
  if (hasil.voting.length) {
    konten.push(
      judul('Hasil voting'),
      daftar(hasil.voting.map((v) => `${v.pertanyaan}: ${v.opsi.map((o, i) => `${o} — ${v.jumlah[i] ?? 0}`).join(', ')}`)),
    );
  }
  if (hasil.tamu.length) konten.push(judul('Tamu'), daftar(hasil.tamu));

  return {
    judul: hasil.rapat.judul,
    tanggal: mulai.tanggal,
    waktu_mulai: mulai.jam,
    waktu_selesai: selesai,
    tempat: TEMPAT_RAPAT_DARING,
    departemen_id: hasil.rapat.departemen_id,
    konten: { type: 'doc', content: konten },
    keputusan: r?.keputusan ?? [],
    kehadiran: hasil.kehadiran.map((k) => ({ user_id: k.user_id, status: 'HADIR' as const })),
    action_items: (r?.action_items ?? []).map((a) => {
      const pic = a.pic_nama ? (peta.get(normal(a.pic_nama)) ?? null) : null;
      return {
        tugas: a.pic_nama && !pic ? `${a.tugas} (PIC: ${a.pic_nama})` : a.tugas,
        pic_id: pic?.id ?? null,
        pic_nama: pic?.nama ?? null,
        deadline: a.deadline,
      };
    }),
  };
}
