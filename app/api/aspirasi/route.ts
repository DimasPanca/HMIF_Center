/**
 * Form aspirasi publik (ADR-066). Tanpa akun. Yang disimpan hanya isi dan kontak yang tersandi:
 * tidak ada IP, user agent, atau akun. Pembatas laju memakai hash IP (dibersihkan cron harian).
 * Kolom `situs` adalah perangkap bot: manusia tidak melihatnya, jadi isinya berarti bot.
 */

import { createHash } from 'node:crypto';

import { withServiceContext } from '@/lib/db/with-audit-context';
import { kirimAspirasi } from '@/lib/departemen/internal/aspirasi';
import { STATUS_HTTP } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';
import { cekBatas, ipDari, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return gagal('VALIDASI_GAGAL', 'Aspirasi tidak dapat dibaca.', { status: 422 });
  // Bot mengisi kolom tersembunyi: jawab seolah diterima, tetapi jangan simpan.
  if (typeof body.situs === 'string' && body.situs.trim()) {
    return sukses({ diterima: true }, { status: 201 });
  }

  const jejak = createHash('sha256')
    .update(`aspirasi:${ipDari(request.headers)}`)
    .digest('hex')
    .slice(0, 32);
  const batas = await cekBatas(`aspirasi:${jejak}`, 5, 60 * 60);
  if (!batas.ok) {
    return respons429(
      batas,
      'Terlalu banyak aspirasi dari jaringan ini dalam satu jam. Coba lagi nanti.',
    );
  }

  const h = await withServiceContext((tx) =>
    kirimAspirasi(tx, { isi: body.isi, kategori: body.kategori, kontak: body.kontak }),
  );
  return h.ok
    ? sukses({ diterima: true }, { status: 201 })
    : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}
