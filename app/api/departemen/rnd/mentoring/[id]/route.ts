/** Perbarui status, pembimbing, jumlah tim, dan hasil mentoring. */
import { ubahMentoring } from '@/lib/departemen/rnd/mentoring';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, badan] = await Promise.all([params, bacaJson(request)]);
  return jalankanMutasi(request, (tx, k) => ubahMentoring(tx, k, id, badan));
}
