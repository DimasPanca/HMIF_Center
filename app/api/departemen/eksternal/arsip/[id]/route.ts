import { konteksSaatIni } from '@/lib/auth/guard';
import { ambilArsip, hapusArsip } from '@/lib/departemen/eksternal/arsip';
import { jalankanMutasi } from '@/lib/departemen/rute';
import { gagal } from '@/lib/http/respond';

export const runtime = 'nodejs';

/** Unduh berkas arsip (pembaca ruang Eksternal). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const { id } = await params;
  const a = await ambilArsip(konteks, id);
  if (!a) return gagal('TIDAK_DITEMUKAN', 'Arsip tidak ditemukan.', { status: 404 });
  return new Response(new Uint8Array(a.isi), {
    headers: {
      'Content-Type': a.mime,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.nama)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusArsip(tx, k, id));
}
