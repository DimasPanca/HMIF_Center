/**
 * POST /api/rapat/[kode]/ringkas — buat ulang ringkasan AI dari transkrip (ADR-084). Host/co-host rapat itu, atau
 * pengurus yang boleh menulis notulensinya; 5 kali per jam per pengguna. Setelah rapat diakhiri, ringkasan pertama
 * dibuat otomatis (route aksi, `after()`).
 */
import { withServiceContext } from '@/lib/db/with-audit-context';
import { gagal, sukses } from '@/lib/http/respond';
import { jalankanRingkas } from '@/lib/rapat/jalankan-ringkas';
import { jawab, kodeSah, kodeTakDikenal, konteksAktif } from '@/lib/rapat/pemanggil';
import { hasilRapat } from '@/lib/rapat/service';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(_req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!kodeSah(kode)) return kodeTakDikenal();
  const konteks = await konteksAktif();
  if (!konteks) return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  const akses = await withServiceContext((tx) => hasilRapat(tx, konteks, kode));
  if (!akses.ok) return jawab(akses);
  if (akses.nilai.rapat.status !== 'SELESAI') return gagal('KONFLIK', 'Ringkasan dibuat setelah rapat diakhiri.', { status: 409 });
  const batas = await cekBatas(`rapat-ringkas:${konteks.sesi.userId}`, 5, 60 * 60);
  if (!batas.ok) return respons429(batas, 'Sudah 5 kali merangkum dalam sejam. Coba lagi nanti.');
  const r = await jalankanRingkas(kode);
  return r.ok ? sukses(r.nilai) : gagal('RINGKAS_GAGAL', r.pesan, { status: 502 });
}
