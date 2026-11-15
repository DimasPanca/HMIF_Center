import { cekSumberLomba } from '@/lib/departemen/lomba';
import { jalankanMutasi } from '@/lib/departemen/rute';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const runtime = 'nodejs';

/** Server membuka tautan lomba dan memeriksa penyelenggara/nama tertulis di sana. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => cekSumberLomba(tx, k, id, tanggalHariIniJakarta()));
}
