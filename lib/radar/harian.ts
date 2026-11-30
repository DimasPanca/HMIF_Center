/**
 * Putaran radar harian (ADR-073, ADR-075), dipanggil cron `/api/cron/harian` lewat `after()`.
 * SERVER-ONLY. Setiap radar berdiri sendiri: kegagalan satu radar dicatat dan radar berikutnya tetap
 * berjalan.
 */

import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

import { jalankanRadarLomba } from './lomba-otomatis';
import { jalankanRadarSponsor } from './sponsor-otomatis';

if (typeof window !== 'undefined') throw new Error('lib/radar/harian.ts adalah modul server-only.');

export async function jalankanRadarHarian(): Promise<void> {
  const hariIni = tanggalHariIniJakarta();
  const radar: [string, () => Promise<unknown>][] = [
    ['lomba', () => jalankanRadarLomba(hariIni)],
    ['sponsor', () => jalankanRadarSponsor()],
  ];
  for (const [nama, jalan] of radar) {
    try {
      console.warn(`[radar] ${nama} selesai`, JSON.stringify(await jalan()));
    } catch (e) {
      console.error(`[radar] ${nama} gagal: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
