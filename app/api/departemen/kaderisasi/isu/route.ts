/** Simpan berita dari umpan isu nasional sebagai bahan kajian. */

import { simpanBahanIsu } from '@/lib/departemen/kaderisasi/isu';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const badan = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanBahanIsu(tx, k, badan), 201);
}
