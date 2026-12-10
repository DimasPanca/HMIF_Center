/**
 * Putaran radar harian (ADR-073, ADR-075), dipanggil cron `/api/cron/harian` lewat `after()`.
 * SERVER-ONLY. Setiap radar berdiri sendiri: kegagalan satu radar dicatat dan radar berikutnya tetap
 * berjalan.
 */

import { jalankanImporIg } from '@/lib/ig/jalan';
import { konfigIg } from '@/lib/ig/konfig';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

import { jalankanRadarLomba } from './lomba-otomatis';
import { jalankanRadarSponsor } from './sponsor-otomatis';

if (typeof window !== 'undefined') throw new Error('lib/radar/harian.ts adalah modul server-only.');

/** Anggaran detik `after()` cron harian (maxDuration 300) dikurangi cadangan. */
const ANGGARAN_DETIK = 270;

export async function jalankanRadarHarian(): Promise<void> {
  const hariIni = tanggalHariIniJakarta();
  const mulai = Date.now();
  const radar: [string, () => Promise<unknown>][] = [
    ['lomba', () => jalankanRadarLomba(hariIni)],
    ['sponsor', () => jalankanRadarSponsor()],
    // ADR-085: impor lomba dari Instagram Graph API, terakhir agar radar lain tidak terdesak; memakai sisa waktu fungsi, maks. IG_MAKS_DETIK_CRON.
    [
      'instagram',
      () => {
        const sisa = ANGGARAN_DETIK - Math.round((Date.now() - mulai) / 1000);
        if (sisa < 30) return Promise.resolve({ dilewati: 'WAKTU_HABIS' });
        return jalankanImporIg({ pemicu: 'cron', batasDetik: Math.min(konfigIg().detikCron, sisa) });
      },
    ],
  ];
  for (const [nama, jalan] of radar) {
    try {
      console.warn(`[radar] ${nama} selesai`, JSON.stringify(await jalan()));
    } catch (e) {
      console.error(`[radar] ${nama} gagal: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
