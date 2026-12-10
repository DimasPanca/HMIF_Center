import { cronTerotorisasi } from '@/lib/cron/harian';
import { gagal, sukses } from '@/lib/http/respond';
import { jalankanImporIg } from '@/lib/ig/jalan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Satu jalan dibatasi IG_MAKS_DETIK_CRON (bawaan 150 dtk) di dalam batas fungsi ini.
export const maxDuration = 300;

/**
 * Pemicu impor Instagram untuk penjadwal luar (ADR-085, spec §5.6): cron-job.org, GitHub Actions, dsb.
 * `Authorization: Bearer ${CRON_SECRET}`. Jalan bersamaan ditolak oleh kunci (`dilewati: SEDANG_BERJALAN`).
 */
async function jalankan(req: Request) {
  if (!cronTerotorisasi(req.headers.get('authorization'))) return gagal('TIDAK_BERHAK', 'Cron tidak sah.', { status: 401 });
  return sukses(await jalankanImporIg({ pemicu: 'penjadwal' }));
}

export const GET = jalankan;
export const POST = jalankan;
