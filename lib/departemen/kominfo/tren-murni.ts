/**
 * Tren konten Kominfo (ADR-074). Modul MURNI: tanpa jaringan dan tanpa DB, diuji unit.
 *
 * - Google Trends harian Indonesia (RSS `trends.google.com/trending/rss?geo=ID`).
 * - Topik teknologi paling ramai: frasa yang berulang di judul berita teknologi beberapa media.
 * - Penanda topik sensitif (politik, konflik, kematian, bencana, kriminal, SARA, konten dewasa)
 *   supaya tidak dijadikan konten himpunan.
 * - Pengurai jawaban AI "ide konten dari tren".
 */

export interface BeritaTren {
  judul: string;
  tautan: string;
  sumber: string;
}

export interface TrenGoogle {
  judul: string;
  /** "500+", "2.000+" dsb. dari Google. */
  lalulintas: string;
  berita: BeritaTren[];
  sensitif: boolean;
}

export interface TopikRamai {
  topik: string;
  /** Jumlah judul berbeda yang memuat topik ini. */
  jumlah: number;
  /** Jumlah media berbeda. */
  media: number;
  contoh: BeritaTren[];
}

export const FORMAT_IDE = ['FEED', 'CAROUSEL', 'REELS', 'STORY', 'ARTIKEL'] as const;
export type FormatIde = (typeof FORMAT_IDE)[number];

export interface IdeTren {
  judul: string;
  format: FormatIde;
  sudut: string;
  tren: string;
}

const ENTITAS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const bersih = (t: string) =>
  t
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITAS[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
const tag = (blok: string, nama: string) =>
  blok.match(new RegExp(`<${nama}(?:\\s[^>]*)?>([\\s\\S]*?)</${nama}>`, 'i'))?.[1] ?? '';

const SENSITIF =
  /meninggal|tewas|wafat|kematian|jenazah|bunuh|pembunuhan|perang|serangan|rudal|militer|tentara|mossad|israel|iran|palestina|gaza|teror|bom\b|pemilu|pilkada|partai|politik|politikus|caleg|presiden|menteri|wapres|\bdpr\b|kpk|korupsi|tersangka|ditangkap|polisi|narkoba|sabu|pemerkosaan|pelecehan|cabul|porn|xnxx|xvideos|bokep|judi|slot|togel|gempa|banjir|longsor|tsunami|kecelakaan|kebakaran|korban|hoaks|sara\b|kafir|demo\b|unjuk rasa|kerusuhan|perampasan|\bruu\b|undang-undang|pengadilan|sidang|vonis|penjara/i;

/** Topik yang tidak pantas dijadikan konten himpunan (tetap boleh ditampilkan sebagai informasi). */
export const topikSensitif = (...teks: string[]) => SENSITIF.test(teks.join(' '));

/** Pengurai RSS Google Trends (`ht:approx_traffic`, `ht:news_item`). */
export function uraiTrenGoogle(xml: string): TrenGoogle[] {
  const hasil: TrenGoogle[] = [];
  for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const blok = m[1] ?? '';
    const judul = bersih(tag(blok, 'title'));
    if (!judul) continue;
    const berita: BeritaTren[] = [];
    for (const n of blok.matchAll(/<ht:news_item>([\s\S]*?)<\/ht:news_item>/gi)) {
      const b = n[1] ?? '';
      const tautan = bersih(tag(b, 'ht:news_item_url'));
      const jb = bersih(tag(b, 'ht:news_item_title'));
      if (jb && /^https?:\/\//.test(tautan))
        berita.push({ judul: jb.slice(0, 300), tautan, sumber: bersih(tag(b, 'ht:news_item_source')).slice(0, 100) });
    }
    hasil.push({
      judul: judul.slice(0, 200),
      lalulintas: bersih(tag(blok, 'ht:approx_traffic')),
      berita: berita.slice(0, 3),
      sensitif: topikSensitif(judul, ...berita.map((b) => b.judul)),
    });
  }
  return hasil;
}

const KATA_HENTI = new Set(
  `yang dan di ke dari untuk dengan pada ini itu atau juga akan dalam tidak bisa ada jadi agar karena oleh sebagai
  lebih baru cara apa kini resmi segera hingga saat usai jelang soal bagi para mulai masih sudah telah belum
  tak bakal kata buat punya makin paling begini begitu berikut simak daftar fitur harga hari tahun bulan
  pekan minggu jam semua banyak dua tiga satu kali versi update terbaru inilah ternyata lewat via vs
  the and for with from that this your you are was will has have new how why what when its into over more
  after about can get now not but out who says say just first best top big one two week year day
  indonesia indonesian teknologi tekno tech news update ri rp temukan ditemukan menemukan pakai dipakai memakai
  bikin rilis merilis hadir luncurkan meluncurkan diluncurkan kembangkan mengembangkan berhasil bantah sebut
  disebut awas mau ingin begini ilmuwan peneliti terkait usai jadi dapat kena diduga ungkap mengungkap
  bakal tetap nih loh dong gak nggak cek lihat tips cara-cara gratis diskon promo juta miliar triliun ribu
  main lalu hidup sambil rela demi lagi viral pusat foto video`.split(/\s+/),
);

const token = (judul: string) =>
  judul
    .toLowerCase()
    .replace(/[“”"'‘’]/g, '')
    .replace(/[^a-z0-9+.#\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter(Boolean);

const kataBerarti = (t: string) =>
  !KATA_HENTI.has(t) && !/^\d+$/.test(t) && (t.length >= 3 || /^(ai|5g|6g|os|vr|ar|ev|ui|ux)$/.test(t));

/** Frasa sesuai ejaan aslinya di judul (untuk tampilan), atau versi huruf kecil bila tidak ketemu. */
function ejaanAsli(frasa: string, judul: string[]): string {
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])${frasa.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`,
    'iu',
  );
  for (const j of judul) {
    const m = j.match(re);
    if (m) return m[0];
  }
  return frasa;
}

/**
 * Topik paling ramai: unigram dan bigram (tanpa kata henti) yang muncul di minimal `minJudul` judul
 * berbeda dari minimal 2 media. Unigram yang hampir selalu muncul sebagai bagian bigram yang sama
 * diwakili bigramnya saja.
 */
export function topikRamai(berita: readonly BeritaTren[], maks = 8, minJudul = 3): TopikRamai[] {
  const peta = new Map<string, { judul: Set<number>; media: Set<string> }>();
  berita.forEach((b, i) => {
    const t = token(b.judul);
    const frasa = new Set<string>();
    t.forEach((w, k) => {
      if (kataBerarti(w)) frasa.add(w);
      const n = t[k + 1];
      if (n && kataBerarti(w) && kataBerarti(n)) frasa.add(`${w} ${n}`);
    });
    for (const f of frasa) {
      const e = peta.get(f) ?? { judul: new Set<number>(), media: new Set<string>() };
      e.judul.add(i);
      e.media.add(b.sumber);
      peta.set(f, e);
    }
  });
  const calon = [...peta.entries()]
    .filter(([, e]) => e.judul.size >= minJudul && e.media.size >= 2)
    .map(([f, e]) => ({ f, e }));
  const bigram = calon.filter((c) => c.f.includes(' '));
  const terpilih = calon.filter(
    (c) =>
      c.f.includes(' ') ||
      !bigram.some((b) => b.f.split(' ').includes(c.f) && b.e.judul.size >= c.e.judul.size * 0.7),
  );
  const judulSemua = berita.map((b) => b.judul);
  const urut = terpilih.sort(
    (a, b) => b.e.judul.size - a.e.judul.size || b.e.media.size - a.e.media.size || b.f.length - a.f.length,
  );
  // Dua topik dari himpunan berita yang persis sama (mis. "SpaceX" dan "Starlink") cukup ditampilkan sekali.
  const unik: typeof urut = [];
  for (const c of urut) {
    const kunci = [...c.e.judul].sort().join(',');
    if (unik.some((u) => [...u.e.judul].sort().join(',') === kunci)) continue;
    unik.push(c);
    if (unik.length >= maks) break;
  }
  return unik
    .map(({ f, e }) => ({
      topik: ejaanAsli(f, judulSemua),
      jumlah: e.judul.size,
      media: e.media.size,
      contoh: [...e.judul].slice(0, 3).map((i) => berita[i]!),
    }));
}

/**
 * Jawaban AI → daftar ide. Hanya ide yang `tren`-nya ada di daftar tren masukan (supaya tidak
 * mengarang tren) dan tidak sensitif yang dipakai. Toleran terhadap pagar ```json.
 */
export function uraiIdeAi(jawaban: string, trenMasukan: readonly string[]): IdeTren[] {
  const awal = jawaban.indexOf('[');
  const akhir = jawaban.lastIndexOf(']');
  if (awal < 0 || akhir <= awal) return [];
  let data: unknown;
  try {
    data = JSON.parse(jawaban.slice(awal, akhir + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const sah = new Map(trenMasukan.map((t) => [t.toLowerCase(), t]));
  const hasil: IdeTren[] = [];
  for (const x of data as Record<string, unknown>[]) {
    const judul = typeof x.judul === 'string' ? x.judul.trim() : '';
    const sudut = typeof x.sudut === 'string' ? x.sudut.trim() : '';
    const tren = sah.get(String(x.tren ?? '').trim().toLowerCase());
    const format = String(x.format ?? '').toUpperCase() as FormatIde;
    if (judul.length < 5 || !tren || topikSensitif(judul, sudut)) continue;
    hasil.push({
      judul: judul.slice(0, 200),
      format: FORMAT_IDE.includes(format) ? format : 'FEED',
      sudut: sudut.slice(0, 500),
      tren,
    });
  }
  return hasil.slice(0, 8);
}
