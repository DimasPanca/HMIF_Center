/**
 * Pembaca RSS bersama untuk Radar (Kaderisasi: isu nasional, Kominfo: ide konten). SERVER-ONLY.
 *
 * Daftar sumber selalu ditetapkan di kode pemanggil, bukan URL dari pengguna, sehingga tidak ada celah
 * SSRF. Hasil di-cache 30 menit per URL; sumber yang gagal memakai cache lama bila ada.
 */

if (typeof window !== 'undefined') throw new Error('lib/radar/rss.ts adalah modul server-only.');

export interface SumberRss {
  kode: string;
  nama: string;
  url: string;
}

export interface BeritaRss {
  judul: string;
  tautan: string;
  sumber: string;
  terbit: string | null;
  cuplikan: string;
}

const ENTITAS: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function bersihkan(teks: string): string {
  return teks
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITAS[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

const ambilTag = (blok: string, tag: string) =>
  blok.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'))?.[1] ?? '';

/** Pengurai RSS 2.0 minimal: <item> berisi title, link, pubDate, description. Murni, diuji unit. */
export function uraiRss(xml: string, sumber: string): BeritaRss[] {
  const hasil: BeritaRss[] = [];
  for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const blok = m[1] ?? '';
    const judul = bersihkan(ambilTag(blok, 'title'));
    const tautan = bersihkan(ambilTag(blok, 'link')) || bersihkan(ambilTag(blok, 'guid'));
    if (!judul || !/^https?:\/\//i.test(tautan)) continue;
    const tgl = new Date(bersihkan(ambilTag(blok, 'pubDate')));
    const cuplikan = bersihkan(ambilTag(blok, 'description'));
    hasil.push({
      judul: judul.slice(0, 500),
      tautan: tautan.slice(0, 1000),
      sumber,
      terbit: Number.isNaN(tgl.getTime()) ? null : tgl.toISOString(),
      cuplikan: cuplikan.length > 280 ? `${cuplikan.slice(0, 277)}…` : cuplikan,
    });
  }
  return hasil;
}

/** Dekode sesuai charset di header atau prolog XML (Tempo memakai ISO-8859-15). */
function dekode(isi: ArrayBuffer, contentType: string | null): string {
  const awal = new TextDecoder('latin1').decode(isi.slice(0, 200));
  const charset =
    contentType?.match(/charset=([\w-]+)/i)?.[1] ?? awal.match(/encoding=["']([\w-]+)["']/i)?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(isi);
  } catch {
    return new TextDecoder('utf-8').decode(isi);
  }
}

const CACHE_MS = 30 * 60 * 1000;
const cache = new Map<string, { kapan: number; data: BeritaRss[] }>();

async function ambilSumber(s: SumberRss): Promise<BeritaRss[]> {
  const c = cache.get(s.url);
  if (c && Date.now() - c.kapan < CACHE_MS) return c.data;
  try {
    const r = await fetch(s.url, {
      headers: {
        'User-Agent': 'HMIF-Center/1.0 (+rss reader)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!r.ok) return c?.data ?? [];
    const data = uraiRss(dekode(await r.arrayBuffer(), r.headers.get('content-type')), s.nama);
    cache.set(s.url, { kapan: Date.now(), data });
    return data;
  } catch {
    return c?.data ?? [];
  }
}

export interface UmpanRss {
  berita: BeritaRss[];
  sumberGagal: string[];
}

/** Gabungan semua sumber, terbaru dulu, judul kembar (beda media) dirapatkan. */
export async function gabungUmpan(sumber: readonly SumberRss[], maks = 300): Promise<UmpanRss> {
  const per = await Promise.all(sumber.map(ambilSumber));
  const sumberGagal = sumber.filter((_, i) => per[i]!.length === 0).map((s) => s.nama);
  const lihat = new Set<string>();
  const berita = per
    .flat()
    .sort((a, b) => (b.terbit ?? '').localeCompare(a.terbit ?? ''))
    .filter((b) => {
      const k = b.judul
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      if (lihat.has(k) || lihat.has(b.tautan)) return false;
      lihat.add(k);
      lihat.add(b.tautan);
      return true;
    })
    .slice(0, maks);
  return { berita, sumberGagal };
}
