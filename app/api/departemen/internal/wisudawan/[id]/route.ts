import { ubahWisudawan } from '@/lib/departemen/internal/wisudawan';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

/** `{ status, kontak, catatan }`. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => ubahWisudawan(tx, k, id, body));
}
