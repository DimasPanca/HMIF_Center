import { imporPrestasi } from '@/lib/departemen/prestasi/prestasi';
import { jalankanMutasi } from '@/lib/departemen/rute';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Internal: impor Excel daftar mahasiswa berprestasi (multipart, berkas `berkas`). */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const f = form?.get('berkas');
  const isi = f && typeof f !== 'string' ? Buffer.from(await f.arrayBuffer()) : null;
  return jalankanMutasi(request, (tx, k) => imporPrestasi(tx, k, isi));
}
