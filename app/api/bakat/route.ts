/**
 * Form pendataan bakat publik (ADR-069). Tanpa akun. Pembatas laju memakai hash IP: longgar (40/jam)
 * karena satu kelas bisa mengisi bersamaan dari wifi kampus yang sama. Kolom `situs` = perangkap bot.
 */

import { createHash } from 'node:crypto';

import { withServiceContext } from '@/lib/db/with-audit-context';
import { kirimBakat } from '@/lib/departemen/mikat/bakat';
import { STATUS_HTTP } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';
import { cekBatas, ipDari, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return gagal('VALIDASI_GAGAL', 'Isian tidak dapat dibaca.', { status: 422 });
  if (typeof body.situs === 'string' && body.situs.trim()) {
    return sukses({ diterima: true }, { status: 201 });
  }
  const jejak = createHash('sha256')
    .update(`bakat:${ipDari(request.headers)}`)
    .digest('hex')
    .slice(0, 32);
  const batas = await cekBatas(`bakat:${jejak}`, 40, 60 * 60);
  if (!batas.ok) {
    return respons429(
      batas,
      'Terlalu banyak isian dari jaringan ini dalam satu jam. Coba lagi nanti.',
    );
  }
  const { situs: _situs, ...isian } = body;
  void _situs;
  const h = await withServiceContext((tx) => kirimBakat(tx, isian));
  return h.ok
    ? sukses({ diterima: true }, { status: 201 })
    : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}
