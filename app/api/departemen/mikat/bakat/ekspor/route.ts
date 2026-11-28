/** Excel data bakat periode aktif (pembaca ruang Minat dan Bakat). */

import { konteksSaatIni } from '@/lib/auth/guard';
import { daftarBakat, eksporBakatExcel } from '@/lib/departemen/mikat/bakat';
import { gagal } from '@/lib/http/respond';

export const runtime = 'nodejs';

export async function GET() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) {
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  }
  const data = await daftarBakat(konteks);
  if (!data) return gagal('TIDAK_DITEMUKAN', 'Data bakat tidak ditemukan.', { status: 404 });
  const berkas = await eksporBakatExcel(data);
  return new Response(new Uint8Array(berkas), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="data-bakat-hmif.xlsx"',
      'Cache-Control': 'private, no-store',
    },
  });
}
