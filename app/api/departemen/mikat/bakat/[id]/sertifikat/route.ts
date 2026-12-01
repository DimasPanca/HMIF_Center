import { konteksSaatIni } from '@/lib/auth/guard';
import { ambilSertifikatBakat } from '@/lib/departemen/mikat/bakat';
import { gagal } from '@/lib/http/respond';

export const runtime = 'nodejs';

/** Sertifikat pendataan bakat (pembaca Ruang Minat dan Bakat, ADR-077). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const { id } = await params;
  const b = await ambilSertifikatBakat(konteks, id);
  if (!b) return gagal('TIDAK_DITEMUKAN', 'Sertifikat tidak ditemukan.', { status: 404 });
  return new Response(new Uint8Array(b.isi), {
    headers: {
      'Content-Type': b.mime,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(b.nama)}`,
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
