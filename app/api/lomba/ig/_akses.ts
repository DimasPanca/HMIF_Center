/** Guard bersama rute `/api/lomba/ig/**` (ADR-085): sesi aktif + departemen pengelola daftar lomba. */
import { konteksSaatIni, type Konteks } from '@/lib/auth/guard';
import { bolehRadarLomba } from '@/lib/departemen/lomba';
import { subjekDari } from '@/lib/departemen/konteks';
import { gagal } from '@/lib/http/respond';

export async function aksesIg(): Promise<{ ok: true; konteks: Konteks } | { ok: false; respons: Response }> {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return { ok: false, respons: gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 }) };
  if (!bolehRadarLomba(await subjekDari(konteks)))
    return { ok: false, respons: gagal('DILARANG', 'Departemen Anda tidak mengelola daftar lomba.', { status: 403 }) };
  return { ok: true, konteks };
}
