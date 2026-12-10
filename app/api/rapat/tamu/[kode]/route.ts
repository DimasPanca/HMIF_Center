/**
 * POST /api/rapat/tamu/[kode] — tamu tanpa akun bergabung (ADR-084). Publik: dijaga batas 10/jam per hash IP, nama
 * tervalidasi, dan host yang mengizinkan dari ruang tunggu. Cookie yang sudah sah untuk rapat ini → kembali masuk.
 */
import { createHash } from 'node:crypto';

import { cookies } from 'next/headers';

import { withServiceContext } from '@/lib/db/with-audit-context';
import { sukses } from '@/lib/http/respond';
import { NAMA_COOKIE_TAMU, nilaiCookieTamu, opsiCookieTamu, uraiCookieTamu } from '@/lib/rapat/cookie-tamu';
import { jawab, kodeSah, kodeTakDikenal } from '@/lib/rapat/pemanggil';
import { gabungTamu, kembaliTamu, pemanggilTamu } from '@/lib/rapat/service';
import { cekBatas, ipDari, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!kodeSah(kode)) return kodeTakDikenal();
  const toples = await cookies();
  const token = uraiCookieTamu(toples.get(NAMA_COOKIE_TAMU)?.value, kode);
  if (token) {
    const lama = await withServiceContext(async (tx) => {
      const p = await pemanggilTamu(tx, kode, token);
      return p?.jenis === 'TAMU' ? kembaliTamu(tx, p.pesertaId) : null;
    });
    if (lama) return jawab(lama);
  }

  const ip = createHash('sha256').update(ipDari(req.headers)).digest('hex').slice(0, 32);
  const batas = await cekBatas(`rapat-tamu:${ip}`, 10, 60 * 60);
  if (!batas.ok) return respons429(batas, 'Terlalu sering bergabung dari jaringan ini. Coba lagi nanti.');
  const badan: unknown = await req.json().catch(() => null);
  const h = await withServiceContext((tx) => gabungTamu(tx, kode, badan));
  if (!h.ok) return jawab(h);
  toples.set(NAMA_COOKIE_TAMU, nilaiCookieTamu(kode, h.nilai.token), opsiCookieTamu(process.env.NODE_ENV === 'production'));
  return sukses({ status: 'LOBI' as const });
}
