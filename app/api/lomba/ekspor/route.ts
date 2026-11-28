/** `?jenis=AKADEMIK&bulan=2026-11` → Excel info lomba (semua pengurus aktif). */

import { konteksSaatIni } from '@/lib/auth/guard';
import {
  daftarLomba,
  eksporLombaExcel,
  JENIS_LOMBA,
  namaBulan,
  type JenisLomba,
} from '@/lib/departemen/lomba';
import { gagal } from '@/lib/http/respond';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) {
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  }
  const q = new URL(request.url).searchParams;
  const jenis = q.get('jenis') as JenisLomba;
  if (!JENIS_LOMBA.includes(jenis))
    return gagal('VALIDASI_GAGAL', 'Jenis lomba tidak sah.', { status: 422 });
  const bulanMentah = q.get('bulan') ?? '';
  const bulan = /^\d{4}-\d{2}$/.test(bulanMentah) ? bulanMentah : null;
  const data = await daftarLomba(konteks.periodeId, jenis, bulan);
  const label = jenis === 'AKADEMIK' ? 'Info Lomba' : 'Info Lomba Non-Akademik';
  const judul = `${label} HMIF${bulan ? ` - ${namaBulan(bulan)}` : ''}`;
  const berkas = await eksporLombaExcel(data, judul);
  const nama = `${label.toLowerCase().replaceAll(' ', '-')}${bulan ? `-${bulan}` : ''}.xlsx`;
  return new Response(new Uint8Array(berkas), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nama}"`,
      'Cache-Control': 'no-store',
    },
  });
}
