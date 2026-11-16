import { simpanMitra } from '@/lib/departemen/eksternal/mitra';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const body = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanMitra(tx, k, body, null), 201);
}
