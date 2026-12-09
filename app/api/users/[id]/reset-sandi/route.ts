/**
 * POST /api/users/[id]/reset-sandi — Admin menyetel password sementara (ADR-081).
 * Body `{ sandi_baru }`. Pengguna wajib menggantinya saat masuk; semua sesinya diakhiri.
 */
import { z } from 'zod';

import { requirePermission } from '@/lib/auth/guard';
import { resetSandiOlehAdmin, STATUS_GAGAL_RESET } from '@/lib/auth/reset-sandi';
import { withAuditContext } from '@/lib/db/with-audit-context';
import { gagal, sukses } from '@/lib/http/respond';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const TANPA_CACHE = { 'Cache-Control': 'no-store' };

export async function POST(request: Request, context: RouteContext) {
  const guard = await requirePermission('user.update');
  if (!guard.ok) return guard.nilai;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return gagal('TIDAK_VALID', 'ID pengguna tidak valid.', { status: 422, headers: TANPA_CACHE });

  const badan: unknown = await request.json().catch(() => null);
  const hasil = await withAuditContext(request, guard.konteks, (tx) => resetSandiOlehAdmin(tx, guard.konteks, id, badan));
  return hasil.ok
    ? sukses(hasil.nilai, { headers: TANPA_CACHE })
    : gagal(hasil.kode, hasil.pesan, { status: STATUS_GAGAL_RESET[hasil.kode], headers: TANPA_CACHE });
}
