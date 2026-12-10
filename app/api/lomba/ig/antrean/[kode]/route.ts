import { withAuditContext } from '@/lib/db/with-audit-context';
import { STATUS_HTTP } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';
import { cobaLagiPos } from '@/lib/ig/panel';

import { aksesIg } from '@/app/api/lomba/ig/_akses';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** "Coba lagi" untuk postingan antrean yang GAGAL 3× (ADR-085). */
export async function POST(req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const a = await aksesIg();
  if (!a.ok) return a.respons;
  const { kode } = await params;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(kode)) return gagal('VALIDASI_GAGAL', 'Kode postingan tidak valid.', { status: 422 });
  const h = await withAuditContext(req, a.konteks, (tx) => cobaLagiPos(tx, kode));
  return h.ok ? sukses(h.nilai) : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}
