import { hapusMahasiswa } from '@/lib/departemen/kaderisasi/mahasiswa';
import { jalankanMutasi } from '@/lib/departemen/rute';

export async function DELETE(request: Request, { params }: { params: Promise<{ nim: string }> }) {
  const { nim } = await params;
  return jalankanMutasi(request, (tx, k) => hapusMahasiswa(tx, k, nim));
}
