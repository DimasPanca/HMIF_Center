import { hapusEvaluasi } from '@/lib/departemen/internal/evaluasi';
import { jalankanMutasi } from '@/lib/departemen/rute';

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusEvaluasi(tx, k, id));
}
