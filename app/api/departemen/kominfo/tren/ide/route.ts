import { konteksSaatIni } from '@/lib/auth/guard';
import { STATUS_HTTP } from '@/lib/departemen/konteks';
import { ideDariTren } from '@/lib/departemen/kominfo/tren';
import { gagal, sukses } from '@/lib/http/respond';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Ide konten dari tren dengan AI (ADR-074). `{ segarkan: true }` membuang cache 3 jam. */
export async function POST(request: Request) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const badan = (await request.json().catch(() => null)) as { segarkan?: unknown } | null;
  const segarkan = badan?.segarkan === true;
  if (segarkan) {
    const batas = await cekBatas(`ide-tren:${konteks.sesi.userId}`, 10, 60 * 60);
    if (!batas.ok) return respons429(batas, 'Ide dari tren sudah dibuat ulang berkali-kali. Coba lagi nanti.');
  }
  const h = await ideDariTren(konteks, segarkan);
  return h.ok ? sukses(h.nilai) : gagal(h.kode, h.pesan, { status: STATUS_HTTP[h.kode] });
}
