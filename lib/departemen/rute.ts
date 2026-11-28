/**
 * Pembungkus rute API Ruang Departemen: sesi wajib, mutasi lewat withAuditContext (K-09), hasil
 * service diterjemahkan ke envelope K-02.
 */

import { konteksSaatIni, type Konteks } from '@/lib/auth/guard';
import { withAuditContext, type TxKlien } from '@/lib/db/with-audit-context';
import { gagal, sukses } from '@/lib/http/respond';

import { STATUS_HTTP, type Hasil } from './konteks';

export async function jalankanMutasi<T>(
  request: Request,
  fn: (tx: TxKlien, konteks: Konteks) => Promise<Hasil<T>>,
  statusSukses = 200,
) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) {
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  }
  const h = await withAuditContext(request, konteks, (tx) => fn(tx, konteks));
  return h.ok
    ? sukses(h.nilai, { status: statusSukses })
    : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}

export const bacaJson = async (request: Request): Promise<unknown> =>
  request.json().catch(() => null);
