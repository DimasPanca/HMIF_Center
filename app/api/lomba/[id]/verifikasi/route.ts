import { tandaiTerverifikasi } from '@/lib/departemen/lomba';
import { jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => tandaiTerverifikasi(tx, k, id));
}
