/** Impor data mahasiswa dari Excel (multipart: berkas .xlsx). */

import { MAKS_IMPOR, imporMahasiswa } from '@/lib/departemen/kaderisasi/mahasiswa';
import { jalankanMutasi } from '@/lib/departemen/rute';
import { gagal } from '@/lib/http/respond';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAKS_IMPOR + 64 * 1024) {
    return gagal('VALIDASI_GAGAL', 'Berkas Excel maksimal 5 MB.', { status: 413 });
  }
  let isi: Buffer | null = null;
  try {
    const f = (await request.formData()).get('berkas');
    if (f instanceof File && f.size > 0) isi = Buffer.from(await f.arrayBuffer());
  } catch {
    return gagal('VALIDASI_GAGAL', 'Unggahan tidak dapat dibaca.', { status: 422 });
  }
  return jalankanMutasi(request, (tx, k) => imporMahasiswa(tx, k, isi));
}
