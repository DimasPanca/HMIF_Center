import { withAuditContext } from '@/lib/db/with-audit-context';
import { STATUS_HTTP, type Hasil } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';
import { konfigIg } from '@/lib/ig/konfig';
import { tambahAkun, ubahAkun } from '@/lib/ig/panel';

import { aksesIg } from '@/app/api/lomba/ig/_akses';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const kirim = <T,>(h: Hasil<T>, status = 200) => (h.ok ? sukses(h.nilai, { status }) : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] }));

/** Tambah akun sumber Instagram (ADR-085). Hanya akun Business/Creator yang bisa dibaca Business Discovery. */
export async function POST(req: Request) {
  const a = await aksesIg();
  if (!a.ok) return a.respons;
  const body = await req.json().catch(() => null);
  return kirim(await withAuditContext(req, a.konteks, (tx) => tambahAkun(tx, body, a.konteks.sesi.userId, konfigIg().maksAkun)), 201);
}

/** Aktifkan / nonaktifkan akun sumber. */
export async function PATCH(req: Request) {
  const a = await aksesIg();
  if (!a.ok) return a.respons;
  const body = await req.json().catch(() => null);
  return kirim(await withAuditContext(req, a.konteks, (tx) => ubahAkun(tx, body, konfigIg().maksAkun)));
}
