/**
 * Form pendataan bakat publik (ADR-069, sertifikat ADR-077). Tanpa akun. Menerima JSON atau multipart
 * (`data` + berkas `sertifikat`). Pembatas laju memakai hash IP: longgar (40/jam) karena satu kelas bisa
 * mengisi bersamaan dari wifi kampus yang sama. Kolom `situs` = perangkap bot.
 */

import { bacaKirimanPublik, jejakIp } from '@/lib/berkas/form-publik';
import { kirimBakatPublik } from '@/lib/departemen/mikat/bakat';
import { STATUS_HTTP } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';
import { cekBatas, ipDari, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const k = await bacaKirimanPublik(request, ['sertifikat']);
  if ('galat' in k) return gagal('VALIDASI_GAGAL', k.galat, { status: 422 });
  if (k.bot) return sukses({ diterima: true }, { status: 201 });
  const batas = await cekBatas(`bakat:${jejakIp('bakat', ipDari(request.headers))}`, 40, 60 * 60);
  if (!batas.ok) {
    return respons429(batas, 'Terlalu banyak isian dari jaringan ini dalam satu jam. Coba lagi nanti.');
  }
  const h = await kirimBakatPublik(k.isian, k.berkas.sertifikat ?? null);
  return h.ok
    ? sukses({ diterima: true }, { status: 201 })
    : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}
