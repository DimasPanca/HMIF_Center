/**
 * Penentu pemanggil route Rapat Daring (ADR-084). SERVER-ONLY.
 *
 * `/api/rapat/**` terbuka di middleware karena tamu tidak punya sesi; setiap handler menentukan pemanggilnya di
 * sini: sesi pengurus lebih dulu, lalu cookie tamu yang hanya sah untuk rapat dengan kode yang sama.
 */
import { cookies } from 'next/headers';

import { konteksSaatIni, type Konteks } from '@/lib/auth/guard';
import { withAuditContext, withServiceContext, type TxKlien } from '@/lib/db/with-audit-context';
import { gagal, sukses } from '@/lib/http/respond';

import { NAMA_COOKIE_TAMU, uraiCookieTamu } from './cookie-tamu';
import { type HasilRapat, type KodeGagalRapat, type Pemanggil, pemanggilTamu } from './service';
import { KODE_RAPAT } from './skema';

if (typeof window !== 'undefined') throw new Error('lib/rapat/pemanggil.ts adalah modul server-only.');

export const STATUS_KODE: Record<KodeGagalRapat, number> = {
  TIDAK_DITEMUKAN: 404,
  DILARANG: 403,
  BELUM_MASUK: 403,
  PENUH: 409,
  SELESAI: 410,
  VALIDASI_GAGAL: 422,
  KUOTA_HABIS: 429,
};

export const kodeSah = (kode: string) => KODE_RAPAT.test(kode);

export function jawab<T>(h: HasilRapat<T>) {
  return h.ok ? sukses(h.nilai) : gagal(h.kode, h.pesan, { status: STATUS_KODE[h.kode] });
}

export const tanpaPemanggil = () => gagal('TIDAK_TERAUTENTIKASI', 'Masuk atau bergabung ke rapat terlebih dahulu.', { status: 401 });
export const kodeTakDikenal = () => gagal('TIDAK_DITEMUKAN', 'Rapat tidak ditemukan.', { status: 404 });

export async function konteksAktif(): Promise<Konteks | null> {
  const k = await konteksSaatIni();
  return k?.sesi.isActive ? k : null;
}

/** `baca`: hanya untuk GET keadaan — cookie tamu tetap dikenali setelah rapat selesai agar halaman tamu tahu. */
export async function pemanggilRapat(kode: string, opsi: { baca?: boolean } = {}): Promise<Pemanggil | null> {
  const k = await konteksAktif();
  if (k) return { jenis: 'PENGURUS', konteks: k };
  const token = uraiCookieTamu((await cookies()).get(NAMA_COOKIE_TAMU)?.value, kode);
  if (!token) return null;
  return withServiceContext((tx) => pemanggilTamu(tx, kode, token, { bolehSelesai: opsi.baca === true }));
}

/** Transaksi untuk pemanggil: pengurus tercatat di audit sebagai pelaku, tamu sebagai sistem. */
export function transaksi<T>(req: Request, p: Pemanggil, fn: (tx: TxKlien) => Promise<T>): Promise<T> {
  return p.jenis === 'PENGURUS' ? withAuditContext(req, p.konteks, fn) : withServiceContext(fn);
}

/** Kunci batas laju per peserta: id pengguna atau id peserta tamu. */
export const kunciPemanggil = (p: Pemanggil) => (p.jenis === 'PENGURUS' ? p.konteks.sesi.userId : p.pesertaId);
