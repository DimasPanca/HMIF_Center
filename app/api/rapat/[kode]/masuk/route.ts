/** POST /api/rapat/[kode]/masuk — pengurus masuk rapat (ADR-084). Peran periode aktif → langsung; selain itu lobi. */
import { withAuditContext } from '@/lib/db/with-audit-context';
import { gagal } from '@/lib/http/respond';
import { jawab, kodeSah, kodeTakDikenal, konteksAktif } from '@/lib/rapat/pemanggil';
import { masukPengurus } from '@/lib/rapat/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!kodeSah(kode)) return kodeTakDikenal();
  const konteks = await konteksAktif();
  if (!konteks) return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  return jawab(await withAuditContext(req, konteks, (tx) => masukPengurus(tx, konteks, kode)));
}
