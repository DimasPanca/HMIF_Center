import { hapusBakat, ubahTindakLanjut } from '@/lib/departemen/mikat/bakat';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

/** Tindak lanjut: `{ status: 'BELUM' | 'SUDAH', catatan }`. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, badan] = await Promise.all([params, bacaJson(request)]);
  return jalankanMutasi(request, (tx, k) => ubahTindakLanjut(tx, k, id, badan));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusBakat(tx, k, id));
}
