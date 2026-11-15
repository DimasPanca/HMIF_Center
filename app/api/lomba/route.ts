import { simpanLomba } from '@/lib/departemen/lomba';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const body = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanLomba(tx, k, body, null), 201);
}
