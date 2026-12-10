/** POST /api/rapat/[kode]/transkrip — potongan transkrip ucapan pemanggil (ADR-084). Diabaikan bila catat mati. */
import { jawab, kodeSah, kodeTakDikenal, kunciPemanggil, pemanggilRapat, tanpaPemanggil, transaksi } from '@/lib/rapat/pemanggil';
import { tambahTranskrip } from '@/lib/rapat/service';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!kodeSah(kode)) return kodeTakDikenal();
  const p = await pemanggilRapat(kode);
  if (!p) return tanpaPemanggil();
  const b = await cekBatas(`rapat-transkrip:${kunciPemanggil(p)}`, 20, 60);
  if (!b.ok) return respons429(b, 'Terlalu sering mengirim transkrip.');
  const badan: unknown = await req.json().catch(() => null);
  return jawab(await transaksi(req, p, (tx) => tambahTranskrip(tx, p, kode, badan)));
}
