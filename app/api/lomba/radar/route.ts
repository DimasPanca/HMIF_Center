import { konteksSaatIni } from '@/lib/auth/guard';
import { bolehRadarLomba } from '@/lib/departemen/lomba';
import { subjekDari } from '@/lib/departemen/konteks';
import { gagal, sukses } from '@/lib/http/respond';
import { jalankanRadarLomba } from '@/lib/radar/lomba-otomatis';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Belasan halaman agregator + pembukaan berita; jauh di bawah batas ini dalam praktik.
export const maxDuration = 180;

/** Tombol "Cari lomba terbaru" (ADR-073). Radar yang sama dengan cron harian. */
export async function POST() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  if (!bolehRadarLomba(await subjekDari(konteks)))
    return gagal('DILARANG', 'Departemen Anda tidak mengelola daftar lomba.', { status: 403 });
  const batas = await cekBatas('radar-lomba', 6, 60 * 60);
  if (!batas.ok) return respons429(batas, 'Radar lomba baru saja dijalankan. Coba lagi nanti.');
  const ringkas = await jalankanRadarLomba(tanggalHariIniJakarta());
  return sukses(ringkas);
}
