import { konteksSaatIni } from '@/lib/auth/guard';
import { anggotaDept } from '@/lib/departemen/akses';
import { subjekDari } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';
import { jalankanRadarSponsor } from '@/lib/radar/sponsor-otomatis';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

/** Tombol "Cari bukti otomatis" Ruang Eksternal (ADR-075). Radar yang sama dengan cron harian. */
export async function POST() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  if (!anggotaDept(await subjekDari(konteks), 'EKS'))
    return gagal('DILARANG', 'Hanya pengurus Eksternal yang bisa menjalankan radar sponsor.', { status: 403 });
  const batas = await cekBatas('radar-sponsor', 4, 60 * 60);
  if (!batas.ok) return respons429(batas, 'Radar sponsor baru saja dijalankan. Coba lagi nanti.');
  return sukses(await jalankanRadarSponsor());
}
