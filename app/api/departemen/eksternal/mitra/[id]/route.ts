import { hapusMitra, simpanMitra } from '@/lib/departemen/eksternal/mitra';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanMitra(tx, k, body, id));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusMitra(tx, k, id));
}
