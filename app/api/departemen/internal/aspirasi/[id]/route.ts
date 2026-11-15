import { ubahAspirasi } from '@/lib/departemen/internal/aspirasi';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

/** Kadept Internal / Ketua: `{ status, catatan }`. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => ubahAspirasi(tx, k, id, body));
}
