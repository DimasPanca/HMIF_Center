import { simpanIde } from '@/lib/departemen/kominfo/konten';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const badan = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanIde(tx, k, badan), 201);
}
