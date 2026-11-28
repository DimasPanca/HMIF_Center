import { konteksSaatIni } from '@/lib/auth/guard';
import { ambilBerkasAset, BISA_PRATINJAU, hapusAset } from '@/lib/departemen/kominfo/aset';
import { jalankanMutasi } from '@/lib/departemen/rute';
import { gagal } from '@/lib/http/respond';

export const runtime = 'nodejs';

/**
 * Unduh aset (semua pengurus aktif). `?pratinjau=1` menyajikan gambar inline untuk thumbnail, dengan
 * CSP sandbox sehingga SVG yang dibuka langsung tetap tidak bisa menjalankan apa pun.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const { id } = await params;
  const a = await ambilBerkasAset(konteks, id);
  if (!a) return gagal('TIDAK_DITEMUKAN', 'Aset tidak ditemukan.', { status: 404 });
  const inline =
    new URL(request.url).searchParams.get('pratinjau') === '1' && BISA_PRATINJAU.has(a.mime);
  return new Response(new Uint8Array(a.isi), {
    headers: {
      'Content-Type': a.mime,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nama)}`,
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusAset(tx, k, id));
}
