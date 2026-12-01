/**
 * Wilayah yang terjangkau dari Serang (ADR-076): Banten, Jabodetabek, sampai Bandung. Modul MURNI.
 * Dipakai radar lomba non-akademik (lomba luring harus dekat) dan radar sponsor (perusahaan yang bisa
 * didatangi). Urutan menentukan prioritas tampil: Jakarta dulu, lalu Banten, lalu Jawa Barat.
 */

const KOTA: readonly [RegExp, string, number][] = [
  [/\bjakarta (selatan|pusat|barat|timur|utara)\b/i, 'Jakarta', 0],
  [/\b(dki jakarta|jakarta|kuningan city|sudirman|thamrin|scbd|mega kuningan|kelapa gading)\b/i, 'Jakarta', 0],
  [/\b(tangerang selatan|tangsel|bsd|serpong|bintaro|alam sutera|gading serpong)\b/i, 'Tangerang Selatan', 1],
  [/\btangerang\b/i, 'Tangerang', 1],
  [/\b(serang|untirta)\b/i, 'Serang', 1],
  [/\bcilegon\b/i, 'Cilegon', 1],
  [/\b(pandeglang|lebak|rangkasbitung)\b/i, 'Banten', 1],
  [/\bbanten\b/i, 'Banten', 1],
  [/\b(bekasi|cikarang)\b/i, 'Bekasi', 2],
  [/\bdepok\b/i, 'Depok', 2],
  [/\bbogor\b/i, 'Bogor', 2],
  [/\bkarawang\b/i, 'Karawang', 2],
  [/\bpurwakarta\b/i, 'Purwakarta', 2],
  [/\b(bandung|cimahi|jatinangor)\b/i, 'Bandung', 2],
  [/\bjawa barat\b/i, 'Jawa Barat', 2],
];

/** Kota terjangkau pertama yang disebut di teks (urutan prioritas daftar), atau `null`. */
export function kotaDekat(teks: string): string | null {
  for (const [re, kota] of KOTA) if (re.test(teks)) return kota;
  return null;
}

/** Peringkat tampil: 0 Jakarta, 1 Banten, 2 Jawa Barat sampai Bandung, 3 tidak diketahui. */
export function peringkatLokasi(lokasi: string | null | undefined): number {
  if (!lokasi) return 3;
  for (const [re, , p] of KOTA) if (re.test(lokasi)) return p;
  return 3;
}

/** Lomba yang bisa diikuti dari mana saja: e-sport dan lomba yang seluruhnya daring. */
export const lombaDaring = (...teks: string[]) =>
  /e-?sport|mobile legends|valorant|pubg|free fire|efootball|fifa|dota/i.test(teks.join(' '));
