/**
 * Pengambil halaman untuk Radar otomatis (ADR-073). SERVER-ONLY.
 *
 * Semua URL yang diambil di sini ditetapkan kode (situs agregator, pencarian Bing News dengan kueri
 * tetap) atau hasil pencarian itu yang lalu dibuka lewat `ambilSumber` (validator: host internal
 * ditolak, pengalihan diperiksa ulang). Robot memperkenalkan diri lewat User-Agent dan berjalan
 * berurutan supaya tidak membebani situs sumber.
 */

import { uraiRss, type BeritaRss } from './rss';
import { tautanAsliBing } from './urai-lomba';

if (typeof window !== 'undefined') throw new Error('lib/radar/web.ts adalah modul server-only.');

export const UA_RADAR = 'Mozilla/5.0 (compatible; HMIF-Center-Radar/1.0; +https://hmif-center.vercel.app)';

/** HTML/XML mentah dari URL tetap; `null` bila gagal (sumber gagal tidak menghentikan radar). */
export async function ambilMentah(url: string, accept = 'text/html,application/xhtml+xml'): Promise<string | null> {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA_RADAR, Accept: accept, 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.6' },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    if (!r.ok) return null;
    return (await r.text()).slice(0, 2_000_000);
  } catch {
    return null;
  }
}

/** Hasil Bing News (RSS) untuk satu kueri, tautan sudah diganti ke halaman asli penerbit. */
export async function cariBeritaBing(kueri: string): Promise<BeritaRss[]> {
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(kueri)}&format=rss&setlang=id&cc=ID`;
  const xml = await ambilMentah(url, 'application/rss+xml, application/xml, text/xml');
  if (!xml) return [];
  return uraiRss(xml, 'Bing News').map((b) => ({ ...b, tautan: tautanAsliBing(b.tautan) }));
}

export const jeda = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Menjalankan `fn` untuk tiap butir dengan paling banyak `n` sekaligus. */
export async function petaTerbatas<T, H>(butir: readonly T[], n: number, fn: (b: T) => Promise<H>): Promise<H[]> {
  const hasil: H[] = new Array(butir.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, butir.length) }, async () => {
      while (i < butir.length) {
        const k = i++;
        hasil[k] = await fn(butir[k]!);
      }
    }),
  );
  return hasil;
}
