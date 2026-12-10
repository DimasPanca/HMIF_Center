/** POST /api/rapat — buat rapat daring (ADR-084). Hanya pengurus periode aktif; 10 rapat/jam per pengguna. */
import { withAuditContext } from '@/lib/db/with-audit-context';
import { gagal } from '@/lib/http/respond';
import { jawab, konteksAktif } from '@/lib/rapat/pemanggil';
import { buatRapat } from '@/lib/rapat/service';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const konteks = await konteksAktif();
  if (!konteks) return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const batas = await cekBatas(`rapat-buat:${konteks.sesi.userId}`, 10, 60 * 60);
  if (!batas.ok) return respons429(batas, 'Sudah 10 rapat dalam sejam. Coba lagi nanti.');
  const badan: unknown = await req.json().catch(() => null);
  return jawab(await withAuditContext(req, konteks, (tx) => buatRapat(tx, konteks, badan)));
}
