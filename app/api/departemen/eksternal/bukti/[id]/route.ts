import { hapusBukti, konfirmasiBukti } from '@/lib/departemen/eksternal/mitra';
import { jalankanMutasi } from '@/lib/departemen/rute';

/** Pengurus sudah membuka tautan dan mengonfirmasi bukti yang tidak bisa dicek otomatis. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => konfirmasiBukti(tx, k, id));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusBukti(tx, k, id));
}
