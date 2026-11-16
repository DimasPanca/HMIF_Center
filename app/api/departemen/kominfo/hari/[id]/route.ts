import { hapusHari, simpanHari } from '@/lib/departemen/kominfo/kalender';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, badan] = await Promise.all([params, bacaJson(request)]);
  return jalankanMutasi(request, (tx, k) => simpanHari(tx, k, badan, id));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusHari(tx, k, id));
}
