/** GET /api/rapat/[kode]/keadaan?kursor=&tersembunyi=1 — perubahan rapat sejak kursor (ADR-084). Dicek berkala. */
import { withServiceContext } from '@/lib/db/with-audit-context';
import { jawab, kodeSah, kodeTakDikenal, pemanggilRapat, tanpaPemanggil } from '@/lib/rapat/pemanggil';
import { keadaan } from '@/lib/rapat/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!kodeSah(kode)) return kodeTakDikenal();
  const p = await pemanggilRapat(kode, { baca: true });
  if (!p) return tanpaPemanggil();
  const url = new URL(req.url);
  const kursor = url.searchParams.get('kursor');
  const tersembunyi = url.searchParams.get('tersembunyi') === '1';
  return jawab(await withServiceContext((tx) => keadaan(tx, p, kode, kursor, tersembunyi)));
}
