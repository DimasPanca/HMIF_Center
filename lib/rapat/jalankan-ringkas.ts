/**
 * Menjalankan ringkasan rapat (ADR-084). SERVER-ONLY. Transkrip dibaca dalam satu transaksi singkat, AI dipanggil di
 * luar transaksi (bisa puluhan detik), lalu hasil disimpan dalam transaksi kedua.
 */
import { withServiceContext } from '@/lib/db/with-audit-context';

import { ringkasTranskrip, type RingkasanRapat } from './ringkas';
import { simpanRingkasan, transkripRapat } from './service';

if (typeof window !== 'undefined') throw new Error('lib/rapat/jalankan-ringkas.ts adalah modul server-only.');

const tanggalJakarta = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);

export async function jalankanRingkas(
  kode: string,
): Promise<{ ok: true; nilai: RingkasanRapat } | { ok: false; pesan: string; dilewati?: true }> {
  const t = await withServiceContext((tx) => transkripRapat(tx, kode));
  if (!t) return { ok: false, pesan: 'Rapat tidak ditemukan.' };
  if (!t.pernah_catat) return { ok: false, pesan: 'Pencatatan tidak pernah dinyalakan di rapat ini.', dilewati: true };
  const r = await ringkasTranskrip(t.baris, { judul: t.judul, tanggal: tanggalJakarta(t.mulai_pada) });
  if (!r.ok) return r;
  await withServiceContext((tx) => simpanRingkasan(tx, kode, r.nilai, r.penyedia));
  return { ok: true, nilai: r.nilai };
}
