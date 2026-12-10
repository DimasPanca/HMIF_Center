/**
 * POST /api/cron/lomba-ig — impor caption Instagram dari skrip lokal `scripts/ig-lomba/ambil_ig.py`
 * (ADR-083). Dijaga `Authorization: Bearer ${IG_IMPOR_SECRET}` (bukan sesi; jalur /api/cron di luar
 * middleware sesi, ADR-009). Tanpa rahasia di server selalu menolak.
 */
import { gagal, sukses } from '@/lib/http/respond';
import { depsDb, imporCaptionIg, rahasiaImporSah, SkemaImporIg } from '@/lib/radar/impor-ig';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Maks. 8 caption × satu panggilan AI (biasanya 2–12 detik).
export const maxDuration = 120;

export async function POST(req: Request) {
  if (!rahasiaImporSah(req.headers.get('authorization'), process.env.IG_IMPOR_SECRET))
    return gagal('TIDAK_BERHAK', 'Rahasia impor tidak sah.', { status: 401 });
  const batas = await cekBatas('impor-ig', 120, 60 * 60);
  if (!batas.ok) return respons429(batas, 'Terlalu banyak kiriman. Coba lagi nanti.');

  const p = SkemaImporIg.safeParse(await req.json().catch(() => null));
  if (!p.success) return gagal('VALIDASI_GAGAL', p.error.issues[0]?.message ?? 'Isian tidak valid.', { status: 422 });
  const deps = await depsDb();
  if (!deps) return gagal('BELUM_SIAP', 'Tidak ada periode aktif.', { status: 409 });
  return sukses(await imporCaptionIg(p.data.pos, tanggalHariIniJakarta(), deps));
}
