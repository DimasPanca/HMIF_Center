/** Tambah aset (multipart: nama, kategori, deskripsi, warna (JSON), berkas opsional). Kominfo saja. */

import { konteksSaatIni } from '@/lib/auth/guard';
import { withAuditContext } from '@/lib/db/with-audit-context';
import { simpanAset } from '@/lib/departemen/kominfo/aset';
import { STATUS_HTTP } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';

export const runtime = 'nodejs';
const MAKS_BADAN = 25.5 * 1024 * 1024;

export async function POST(request: Request) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) {
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  }
  if (Number(request.headers.get('content-length') ?? 0) > MAKS_BADAN) {
    return gagal('VALIDASI_GAGAL', 'Berkas maksimal 25 MB.', { status: 413 });
  }
  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return gagal('VALIDASI_GAGAL', 'Unggahan tidak dapat dibaca.', { status: 422 });
  }
  const teks = (k: string) =>
    typeof data.get(k) === 'string' ? (data.get(k) as string) : undefined;
  let warna: unknown = [];
  try {
    warna = JSON.parse(teks('warna') || '[]');
  } catch {
    return gagal('VALIDASI_GAGAL', 'Daftar warna tidak dapat dibaca.', { status: 422 });
  }
  const f = data.get('berkas');
  const berkas =
    f instanceof File && f.size > 0
      ? { isi: Buffer.from(await f.arrayBuffer()), nama: f.name }
      : null;
  const h = await simpanAset(
    (fn) => withAuditContext(request, konteks, fn),
    konteks,
    { nama: teks('nama') ?? '', kategori: teks('kategori'), deskripsi: teks('deskripsi'), warna },
    berkas,
  );
  return h.ok
    ? sukses(h.nilai, { status: 201 })
    : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}
