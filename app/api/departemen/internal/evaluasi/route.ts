import { buatEvaluasi } from '@/lib/departemen/internal/evaluasi';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const body = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => buatEvaluasi(tx, k, body), 201);
}
