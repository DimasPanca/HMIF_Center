import { simpanPenyelenggara } from '@/lib/departemen/rnd/fgd';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const badan = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanPenyelenggara(tx, k, badan), 201);
}
