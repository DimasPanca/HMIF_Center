import { hapusLomba, simpanLomba } from '@/lib/departemen/lomba';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanLomba(tx, k, body, id));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusLomba(tx, k, id));
}
