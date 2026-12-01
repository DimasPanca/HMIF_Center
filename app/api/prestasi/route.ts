/**
 * Form pendataan prestasi publik (ADR-077). Tanpa akun. Multipart: `data` (JSON isian), `foto`
 * (wajib, foto penyerahan penghargaan), `sertifikat` (opsional, JPG/PDF). Berkas dikompres ulang di
 * server. Pembatas laju 20/jam per hash IP; kolom `situs` = perangkap bot.
 */

import { bacaKirimanPublik, jejakIp } from '@/lib/berkas/form-publik';
import { STATUS_HTTP } from '@/lib/departemen/konteks';
import { kirimPrestasi } from '@/lib/departemen/prestasi/prestasi';
import { gagal, sukses } from '@/lib/http/respond';
import { cekBatas, ipDari, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  const k = await bacaKirimanPublik(request, ['foto', 'sertifikat']);
  if ('galat' in k) return gagal('VALIDASI_GAGAL', k.galat, { status: 422 });
  if (k.bot) return sukses({ diterima: true }, { status: 201 });
  const batas = await cekBatas(`prestasi:${jejakIp('prestasi', ipDari(request.headers))}`, 20, 60 * 60);
  if (!batas.ok) return respons429(batas, 'Terlalu banyak isian dari jaringan ini dalam satu jam. Coba lagi nanti.');
  const h = await kirimPrestasi(k.isian, k.berkas.foto ?? null, k.berkas.sertifikat ?? null);
  return h.ok
    ? sukses({ diterima: true }, { status: 201 })
    : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}
