/** Tambah atau perbarui satu mahasiswa (NIM sebagai kunci). */

import { simpanMahasiswa } from '@/lib/departemen/kaderisasi/mahasiswa';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const badan = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => simpanMahasiswa(tx, k, badan));
}
