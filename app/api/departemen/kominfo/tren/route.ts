import { konteksSaatIni } from '@/lib/auth/guard';
import { trenSekarang } from '@/lib/departemen/kominfo/tren';
import { gagal, sukses } from '@/lib/http/respond';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Tren hari ini untuk tab Ide konten Kominfo (ADR-074). */
export async function GET() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const data = await trenSekarang(konteks);
  if (!data) return gagal('DILARANG', 'Tidak punya akses ke Ruang Kominfo.', { status: 403 });
  return sukses(data);
}
