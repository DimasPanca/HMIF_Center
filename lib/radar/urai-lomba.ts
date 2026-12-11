/**
 * Pengurai sumber lomba otomatis (ADR-073). Modul MURNI: tanpa jaringan dan tanpa DB, diuji unit.
 *
 * - infolomba.id: kartu lomba di halaman /events (saring peserta Mahasiswa, urut tenggat).
 * - Bing News: berita "pendaftaran lomba"; tenggat dibaca dari teks halaman beritanya.
 */

export interface KartuLomba {
  nama: string;
  tautan: string;
  peserta: string;
  biaya: string;
  lokasi: string;
  tanggalTeks: string;
  penyelenggara: string;
}

const ENTITAS: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function bersihTeks(t: string): string {
  return t
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITAS[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

const ambil = (blok: string, re: RegExp) => bersihTeks(blok.match(re)?.[1] ?? '');

/** Kartu `.event-container` di halaman daftar infolomba.id (kartu ganda untuk HP disatukan). */
export function uraiKartuInfolomba(html: string, asal = 'https://infolomba.id/'): KartuLomba[] {
  const hasil: KartuLomba[] = [];
  const terlihat = new Set<string>();
  const potongan = html.split(/class="event-container[\s"]/).slice(1);
  for (const blok of potongan) {
    const judul = blok.match(/<h4 class="event-title[^"]*">\s*<a href="([^"]+)">([\s\S]*?)<\/a>/);
    if (!judul) continue;
    let tautan: string;
    try {
      tautan = new URL(judul[1]!, asal).toString();
    } catch {
      continue;
    }
    if (terlihat.has(tautan)) continue;
    terlihat.add(tautan);
    const nama = bersihTeks(judul[2]!);
    if (nama.length < 3) continue;
    hasil.push({
      nama: nama.slice(0, 300),
      tautan,
      peserta: ambil(blok, /class="target[^"]*">([\s\S]*?)<\/div>/),
      biaya: ambil(blok, /class="biaya[^"]*">([\s\S]*?)<\/div>/),
      lokasi: ambil(blok, /class="lokasi[^"]*">([\s\S]*?)<\/div>/),
      tanggalTeks: ambil(blok, /class="tanggal[^"]*">([\s\S]*?)<\/div>/),
      penyelenggara: ambil(blok, /Diselenggarakan oleh<\/span>\s*<br>\s*<span>([\s\S]*?)<\/span>/),
    });
  }
  return hasil;
}

const BULAN: Record<string, number> = {
  jan: 1,
  januari: 1,
  feb: 2,
  februari: 2,
  mar: 3,
  maret: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  ags: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
  january: 1,
  february: 2,
  march: 3,
};

const iso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
};

/**
 * Tanggal AKHIR dari teks rentang infolomba.id: "19 Okt - 15 Nov 2026", "8 - 16 Des 2026",
 * "10 Jul 2026 - 28 Jan 2027", atau tunggal "15 Nov 2026". `null` bila tidak terbaca.
 */
export function tanggalAkhirRentang(teks: string): string | null {
  const bagian = teks
    .split(/\s[-–]\s|–/)
    .map((s) => s.trim())
    .filter(Boolean);
  const akhir = bagian[bagian.length - 1];
  if (!akhir) return null;
  const m = akhir.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})$/);
  if (!m) return null;
  const bln = BULAN[m[2]!.toLowerCase()];
  return bln ? iso(Number(m[3]), bln, Number(m[1])) : null;
}

const POLA_TANGGAL =
  /(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|agu|ags|sep|sept|okt|nov|des)\.?\s+(\d{4})/gi;

/**
 * Tenggat pendaftaran dari teks berita: tanggal pertama yang >= `hariIni` dan muncul paling jauh
 * 160 karakter setelah kata pendaftaran/registrasi/deadline/batas/ditutup. Rentang "1 - 30 Desember
 * 2026" dibaca tanggal akhirnya. `null` bila tidak ada.
 */
export function tenggatDariTeks(teks: string, hariIni: string): string | null {
  const kandidat: string[] = [];
  for (const kw of teks.matchAll(
    /pendaftaran|registrasi|deadline|batas akhir|batas waktu|ditutup|closing/gi,
  )) {
    const jendela = teks.slice(kw.index!, kw.index! + 160);
    for (const m of jendela.matchAll(POLA_TANGGAL)) {
      const rentang = m[0].match(/^(\d{1,2})\s*[-–]\s*(\d{1,2})/);
      const hari = rentang ? Number(rentang[2]) : Number(m[1]);
      const bln = BULAN[m[2]!.toLowerCase()];
      const t = bln ? iso(Number(m[3]), bln, hari) : null;
      if (t && t >= hariIni) kandidat.push(t);
    }
  }
  return kandidat.sort()[0] ?? null;
}

/** Judul berita yang mengumumkan lomba yang masih bisa diikuti, bukan berita juara atau pelepasan. */
export function judulPengumumanLomba(judul: string): boolean {
  const j = judul.toLowerCase();
  if (
    !/lomba|kompetisi|competition|hackathon|olimpiade|olympiad|challenge|kontes|turnamen|sayembara/.test(
      j,
    )
  )
    return false;
  if (
    /juara|menang|raih|meraih|borong|sabet|pemenang|lepas|melepas|sukses|berhasil|torehkan|harumkan|gondol/.test(
      j,
    )
  )
    return false;
  return /daftar|pendaftaran|dibuka|buka|registrasi|ikuti|digelar|gelar|siap|segera|ajak/.test(j);
}

/** Judul berita tanpa nama media di belakang (" - Antara News"). */
export const rapikanJudulBerita = (j: string) => j.replace(/\s+[-|–]\s+[^-|–]{2,60}$/, '').trim();

const NON_AKADEMIK =
  /olahraga|futsal|sepak ?bola|basket|voli|badminton|bulu tangkis|e-?sport|mobile legends|valorant|pubg|free fire|\btari\b|dance|musik|music|\bband\b|vokal|vocal|menyanyi|nyanyi|singing|\bsong|fotografi|photograph|videografi|\bfilm|menggambar|drawing|ilustrasi|mewarnai|komik|stand ?up|fashion|make ?up|baris berbaris|catur|\bseni\b|\bart\b|pencak|karate|taekwondo|renang|\blari\b|marathon|\bsport/;

/**
 * Lomba yang tidak dimasukkan sama sekali (keputusan pemilik 2026-12-11): pidato/speech dan sejenisnya, hukum, puisi
 * dan sastra lisan. Lomba lain (esai, paper, BPC, lingkungan, pertanian, kesehatan, …) tetap masuk walau bukan IT.
 */
const DIKECUALIKAN =
  /pidato|speech|public speaking|(?<!data |digital )story ?telling|mendongeng|dongeng|news ?anchor|pembawa berita|\bmc\b|master of ceremon|protokol|voice ?over|deklamasi|puisi|poetry|\bpoem|sajak|syair|pantun|cerpen|\bhukum|\blaw\b|\blegal\b|moot court|peradilan semu|perundang/i;

/**
 * `true` bila lomba termasuk yang dikecualikan. Dinilai dari nama; bidang ikut dinilai hanya bila berisi satu topik
 * (acara multi-cabang seperti "Menyanyi, Storytelling, Poster Digital" tetap masuk karena ada cabang lain).
 */
export function lombaDikecualikan(nama: string, bidang = ''): boolean {
  if (DIKECUALIKAN.test(nama)) return true;
  const satuTopik = bidang.trim() !== '' && !/[,/&;+]|\bdan\b|\band\b/i.test(bidang);
  return satuTopik && DIKECUALIKAN.test(bidang);
}

/** Kata yang menandakan masih ada cabang lomba lain yang relevan di caption yang sama. */
const CABANG_LAIN =
  /esai|essay|paper|karya tulis|\bl?kti\b|bisnis|business|\bbpc\b|hackathon|olimpiade|olympiad|poster|infografis|desain|design|video|teknologi|technology|\bdata\b|inovasi|innovation|sains|science|debat|debate|cerdas cermat|lingkungan|ui\/?ux|coding|programming|robot/i;

/**
 * Penyaring murah sebelum AI: judul caption (300 karakter pertama) jelas lomba yang dikecualikan dan caption tidak
 * menyebut cabang lain yang relevan → tidak perlu dibaca AI.
 */
export function captionDikecualikan(caption: string): boolean {
  return DIKECUALIKAN.test(caption.slice(0, 300)) && !CABANG_LAIN.test(caption);
}

/** NON_AKADEMIK (Minat dan Bakat) bila nama atau kategori berbau olahraga/seni/e-sport. */
export function jenisLombaDari(...teks: string[]): 'AKADEMIK' | 'NON_AKADEMIK' {
  return NON_AKADEMIK.test(teks.join(' ').toLowerCase()) ? 'NON_AKADEMIK' : 'AKADEMIK';
}

export function kategoriLombaDari(...teks: string[]): 'Internasional' | 'Nasional' {
  return /internasional|international|global|asean|asia|apac|world/i.test(teks.join(' '))
    ? 'Internasional'
    : 'Nasional';
}

/** Tautan asli dari tautan klik Bing News (`apiclick.aspx?...&url=<asli>`). */
export function tautanAsliBing(tautan: string): string {
  try {
    const u = new URL(tautan);
    if (/bing\.com$/i.test(u.hostname)) {
      const asli = u.searchParams.get('url');
      if (asli && /^https?:\/\//i.test(asli)) return asli;
    }
  } catch {
    // dibiarkan apa adanya
  }
  return tautan;
}
