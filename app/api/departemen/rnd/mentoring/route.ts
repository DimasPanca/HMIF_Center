/** Pilih lomba mentoring bulan ini: `{ lomba_id, alasan, pembimbing }`. */
import { pilihMentoring } from '@/lib/departemen/rnd/mentoring';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

export async function POST(request: Request) {
  const badan = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => pilihMentoring(tx, k, badan), 201);
}
