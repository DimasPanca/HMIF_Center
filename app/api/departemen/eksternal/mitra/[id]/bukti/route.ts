import { tambahBukti } from '@/lib/departemen/eksternal/mitra';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const runtime = 'nodejs';

/** `{ jenis, kampus, keterangan, tautan }`: server membuka tautan dan memeriksa kedua nama. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await bacaJson(request);
  return jalankanMutasi(
    request,
    (tx, k) => tambahBukti(tx, k, id, body, tanggalHariIniJakarta()),
    201,
  );
}
