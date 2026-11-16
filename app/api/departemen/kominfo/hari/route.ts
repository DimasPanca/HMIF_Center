import { simpanHari } from '@/lib/departemen/kominfo/kalender';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const badan = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanHari(tx, k, badan), 201);
}
