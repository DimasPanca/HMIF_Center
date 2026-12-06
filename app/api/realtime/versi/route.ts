import { konteksSaatIni } from '@/lib/auth/guard';
import { gagal, sukses } from '@/lib/http/respond';
import { versiKanal } from '@/lib/realtime/versi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Sidik versi kanal untuk pembaruan berkala (ADR-078). `?kanal=proker:<periodeId>` dsb. */
export async function GET(request: Request) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const kanal = new URL(request.url).searchParams.get('kanal') ?? '';
  const versi = await versiKanal(kanal);
  if (versi === null) return gagal('VALIDASI_GAGAL', 'Kanal tidak dikenal.', { status: 422 });
  const r = sukses({ versi });
  r.headers.set('Cache-Control', 'no-store');
  return r;
}
