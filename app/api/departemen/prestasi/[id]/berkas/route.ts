import { konteksSaatIni } from '@/lib/auth/guard';
import { ambilBerkasPrestasi } from '@/lib/departemen/prestasi/prestasi';
import { gagal } from '@/lib/http/respond';

export const runtime = 'nodejs';

/** Foto/sertifikat prestasi untuk Kominfo dan Internal (ADR-077). `?jenis=foto|sertifikat`, `?unduh=1`. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const { id } = await params;
  const q = new URL(request.url).searchParams;
  const jenis = q.get('jenis') === 'sertifikat' ? 'sertifikat' : 'foto';
  const b = await ambilBerkasPrestasi(konteks, id, jenis);
  if (!b) return gagal('TIDAK_DITEMUKAN', 'Berkas tidak ditemukan.', { status: 404 });
  return new Response(new Uint8Array(b.isi), {
    headers: {
      'Content-Type': b.mime,
      'Content-Disposition': `${q.get('unduh') === '1' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(b.nama)}`,
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
