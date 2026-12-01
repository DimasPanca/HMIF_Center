/** Excel daftar mahasiswa berprestasi periode aktif (pembaca Ruang Internal/Kominfo, ADR-077). */

import { konteksSaatIni } from '@/lib/auth/guard';
import { daftarPrestasi, eksporPrestasiExcel } from '@/lib/departemen/prestasi/prestasi';
import { gagal } from '@/lib/http/respond';

export const runtime = 'nodejs';

export async function GET() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const data = await daftarPrestasi(konteks);
  if (!data) return gagal('TIDAK_DITEMUKAN', 'Data prestasi tidak ditemukan.', { status: 404 });
  const berkas = await eksporPrestasiExcel(data);
  return new Response(new Uint8Array(berkas), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="mahasiswa-berprestasi-hmif.xlsx"',
      'Cache-Control': 'private, no-store',
    },
  });
}
