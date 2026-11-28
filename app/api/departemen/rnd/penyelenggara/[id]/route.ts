import { hapusPenyelenggara, simpanPenyelenggara } from '@/lib/departemen/rnd/fgd';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, badan] = await Promise.all([params, bacaJson(request)]);
  return jalankanMutasi(request, (tx, k) => simpanPenyelenggara(tx, k, badan, id));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusPenyelenggara(tx, k, id));
}
