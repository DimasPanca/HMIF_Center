/** Tambah arsip kajian (multipart: judul, topik, ringkasan, tanggal, tautan, berkas opsional). */

import { konteksSaatIni } from '@/lib/auth/guard';
import { withAuditContext } from '@/lib/db/with-audit-context';
import { simpanKajian } from '@/lib/departemen/kaderisasi/kajian';
import { STATUS_HTTP } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';

export const runtime = 'nodejs';
const MAKS_BADAN = 15.5 * 1024 * 1024;

export async function POST(request: Request) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) {
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  }
  if (Number(request.headers.get('content-length') ?? 0) > MAKS_BADAN) {
    return gagal('VALIDASI_GAGAL', 'Berkas maksimal 15 MB.', { status: 413 });
  }
  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return gagal('VALIDASI_GAGAL', 'Unggahan tidak dapat dibaca.', { status: 422 });
  }
  const teks = (k: string) => (typeof data.get(k) === 'string' ? (data.get(k) as string) : undefined);
  const f = data.get('berkas');
  const berkas =
    f instanceof File && f.size > 0 ? { isi: Buffer.from(await f.arrayBuffer()), nama: f.name } : null;
  const h = await simpanKajian(
    (fn) => withAuditContext(request, konteks, fn),
    konteks,
    {
      judul: teks('judul') ?? '',
      topik: teks('topik'),
      ringkasan: teks('ringkasan'),
      tanggal: teks('tanggal'),
      tautan: teks('tautan'),
    },
    berkas,
  );
  return h.ok
    ? sukses(h.nilai, { status: 201 })
    : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}
