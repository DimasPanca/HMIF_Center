/**
 * Validator Radar (docs/ai/FITUR_DEPARTEMEN.md § Keputusan umum).
 *
 * Data yang dicari AI (perusahaan, sponsor, lomba, isu) TIDAK dipercaya begitu saja. Setiap entri
 * wajib membawa tautan sumber, dan server sendiri yang membuka tautan itu untuk memastikan nama
 * yang diklaim benar-benar tertulis di sana. Hasilnya salah satu dari:
 *
 *   LULUS              semua istilah wajib ditemukan di sumber → boleh masuk antrean "Kandidat AI"
 *   PERLU_CEK_MANUAL   sumber tidak bisa dibuka server (diblokir, galat) → manusia yang membuka
 *   DITOLAK            sumber terbuka tetapi klaimnya tidak ada di sana, atau aturan dilanggar
 *
 * LULUS bukan berarti terverifikasi: status "Terverifikasi" hanya diberikan pengurus.
 *
 * Modul murni kecuali `ambilSumber`, yang menerima `fetch` suntikan supaya bisa diuji tanpa
 * jaringan. Tidak ada data pribadi yang lewat sini: hanya informasi publik.
 */

export type Putusan = 'LULUS' | 'PERLU_CEK_MANUAL' | 'DITOLAK';

export interface Alasan {
  kode:
    | 'URL_TIDAK_SAH'
    | 'URL_TERLARANG'
    | 'SUMBER_TIDAK_TERBUKA'
    | 'ISTILAH_TIDAK_DITEMUKAN'
    | 'TENGGAT_LEWAT'
    | 'TENGGAT_TIDAK_SAH'
    | 'DUPLIKAT';
  pesan: string;
}

// ---------------------------------------------------------------------------
// URL
// ---------------------------------------------------------------------------

const POLA_IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/**
 * Host yang tidak boleh dibuka server (mencegah SSRF): localhost, alamat privat, link-local, dan
 * nama internal tanpa titik. Server HMIF Center hanya boleh mengambil halaman web publik.
 */
export function hostTerlarang(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !h ||
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  )
    return true;
  if (h.includes(':')) return true; // IPv6 literal: tidak ada sumber publik yang perlu ini
  const m = POLA_IPV4.exec(h);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  return !h.includes('.');
}

/** URL sumber yang rapi (tanpa fragmen), atau alasan penolakannya. */
export function periksaUrl(masukan: string): { url: string } | { alasan: Alasan } {
  let u: URL;
  try {
    u = new URL(masukan.trim());
  } catch {
    return { alasan: { kode: 'URL_TIDAK_SAH', pesan: 'Tautan sumber bukan alamat web yang sah.' } };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return {
      alasan: {
        kode: 'URL_TIDAK_SAH',
        pesan: 'Tautan sumber harus diawali http:// atau https://.',
      },
    };
  }
  if (
    u.username ||
    u.password ||
    (u.port && u.port !== '80' && u.port !== '443') ||
    hostTerlarang(u.hostname)
  ) {
    return { alasan: { kode: 'URL_TERLARANG', pesan: 'Tautan sumber harus halaman web publik.' } };
  }
  u.hash = '';
  return { url: u.toString() };
}

// ---------------------------------------------------------------------------
// Teks
// ---------------------------------------------------------------------------

/** Huruf kecil, tanpa diakritik, tanda baca menjadi spasi, spasi dirapatkan. */
export function normalkan(teks: string): string {
  return teks
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&amp;/g, ' dan ')
    .replace(/&/g, ' dan ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ENTITAS: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** HTML → teks polos: tanpa skrip/gaya/tag, entitas umum diurai. */
export function htmlKeTeks(html: string): string {
  return html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (utuh, nama: string) => ENTITAS[nama.toLowerCase()] ?? utuh)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Kata umum bentuk badan usaha/lembaga yang sering dihilangkan saat nama ditulis di web. */
const KATA_ABAIKAN = new Set(['pt', 'tbk', 'persero', 'cv', 'ltd', 'inc', 'corp', 'the']);

export interface HasilIstilah {
  istilah: string;
  ditemukan: boolean;
  /** Potongan teks sumber di sekitar temuan (±80 karakter), untuk ditunjukkan ke pengurus. */
  kutipan?: string;
}

/**
 * Apakah `istilah` (nama perusahaan, kampus, lomba) tertulis di `teks` sumber. Cocok bila frasa
 * utuhnya ada, atau semua kata pentingnya muncul berdekatan (≤ 12 kata) agar "PT Telkom
 * Indonesia (Persero) Tbk" tetap cocok dengan "Telkom Indonesia". Satu kata pendek saja (< 4
 * huruf) tidak dianggap bukti.
 */
export function cariIstilah(teks: string, istilah: string): HasilIstilah {
  const sumber = normalkan(teks);
  const frasa = normalkan(istilah);
  if (!frasa) return { istilah, ditemukan: false };

  const kutip = (posisi: number, panjang: number) => {
    const awal = Math.max(0, posisi - 80);
    return sumber.slice(awal, Math.min(sumber.length, posisi + panjang + 80)).trim();
  };

  const utuh = ` ${sumber} `.indexOf(` ${frasa} `);
  if (utuh >= 0) return { istilah, ditemukan: true, kutipan: kutip(utuh, frasa.length) };

  const kata = frasa.split(' ').filter((k) => !KATA_ABAIKAN.has(k));
  if (kata.length === 0 || (kata.length === 1 && kata[0]!.length < 4))
    return { istilah, ditemukan: false };
  const inti = kata.join(' ');
  const posisiInti = ` ${sumber} `.indexOf(` ${inti} `);
  if (posisiInti >= 0) return { istilah, ditemukan: true, kutipan: kutip(posisiInti, inti.length) };
  if (kata.length === 1) return { istilah, ditemukan: false };

  // Semua kata penting muncul dalam satu jendela 12 kata.
  const token = sumber.split(' ');
  const perlu = new Set(kata);
  for (let i = 0; i < token.length; i++) {
    if (!perlu.has(token[i]!)) continue;
    const jendela = new Set(token.slice(i, i + 12));
    if (kata.every((k) => jendela.has(k))) {
      const posisi = token.slice(0, i).join(' ').length;
      return {
        istilah,
        ditemukan: true,
        kutipan: kutip(posisi, token.slice(i, i + 12).join(' ').length),
      };
    }
  }
  return { istilah, ditemukan: false };
}

/** Kunci pembanding duplikat: nama dinormalkan tanpa kata bentuk badan usaha. */
export function kunciDuplikat(nama: string): string {
  return normalkan(nama)
    .split(' ')
    .filter((k) => k && !KATA_ABAIKAN.has(k))
    .join(' ');
}

// ---------------------------------------------------------------------------
// Tanggal
// ---------------------------------------------------------------------------

const POLA_TANGGAL = /^(\d{4})-(\d{2})-(\d{2})$/;

function nomorHari(tanggal: string): number | null {
  const m = POLA_TANGGAL.exec(tanggal);
  if (!m) return null;
  const [t, b, h] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(t, b - 1, h));
  if (d.getUTCFullYear() !== t || d.getUTCMonth() !== b - 1 || d.getUTCDate() !== h) return null;
  return Math.floor(d.getTime() / 86_400_000);
}

/** Selisih hari `tenggat - hariIni` (keduanya `YYYY-MM-DD`); `null` bila salah satunya tidak sah. */
export function sisaHari(tenggat: string, hariIni: string): number | null {
  const a = nomorHari(tenggat);
  const b = nomorHari(hariIni);
  return a === null || b === null ? null : a - b;
}

/** Tenggat harus tanggal sah dan belum lewat (hari ini masih boleh). */
export function periksaTenggat(tenggat: string, hariIni: string): Alasan | null {
  const sisa = sisaHari(tenggat, hariIni);
  if (sisa === null) return { kode: 'TENGGAT_TIDAK_SAH', pesan: 'Tanggal tenggat tidak sah.' };
  if (sisa < 0) return { kode: 'TENGGAT_LEWAT', pesan: 'Tenggat sudah lewat.' };
  return null;
}

// ---------------------------------------------------------------------------
// Mengambil sumber
// ---------------------------------------------------------------------------

export type HasilSumber =
  | { terbuka: true; teks: string; status: number }
  | {
      terbuka: false;
      status: number;
      sebab: 'DIBLOKIR' | 'GALAT' | 'BUKAN_HALAMAN' | 'WAKTU_HABIS';
    };

const BATAS_BYTE = 1_500_000;
const BATAS_WAKTU_MS = 12_000;

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Membuka halaman sumber. Pengalihan diikuti paling banyak 3 kali dan setiap tujuan diperiksa
 * ulang (tidak boleh berakhir di host terlarang). Halaman yang menolak akses otomatis (401, 403,
 * 429, halaman tantangan) dilaporkan DIBLOKIR: tidak diakali, cukup ditandai untuk dicek manusia.
 */
export async function ambilSumber(url: string, ambil: FetchLike = fetch): Promise<HasilSumber> {
  let tujuan = url;
  try {
    for (let lompat = 0; lompat <= 3; lompat++) {
      const cek = periksaUrl(tujuan);
      if ('alasan' in cek) return { terbuka: false, status: 0, sebab: 'GALAT' };
      const r = await ambil(cek.url, {
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(BATAS_WAKTU_MS),
        headers: {
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8',
          'User-Agent': 'HMIF-Center-Radar/1.0',
        },
      });
      if (r.status >= 300 && r.status < 400) {
        const lokasi = r.headers.get('location');
        if (!lokasi) return { terbuka: false, status: r.status, sebab: 'GALAT' };
        tujuan = new URL(lokasi, cek.url).toString();
        continue;
      }
      if ([401, 403, 429, 503].includes(r.status))
        return { terbuka: false, status: r.status, sebab: 'DIBLOKIR' };
      if (!r.ok) return { terbuka: false, status: r.status, sebab: 'GALAT' };
      const jenis = r.headers.get('content-type') ?? '';
      if (!/text\/html|application\/xhtml|text\/plain/i.test(jenis)) {
        return { terbuka: false, status: r.status, sebab: 'BUKAN_HALAMAN' };
      }
      const mentah = (await r.text()).slice(0, BATAS_BYTE);
      return {
        terbuka: true,
        status: r.status,
        teks: /html/i.test(jenis) ? htmlKeTeks(mentah) : mentah,
      };
    }
    return { terbuka: false, status: 0, sebab: 'GALAT' };
  } catch (e) {
    const habis = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return { terbuka: false, status: 0, sebab: habis ? 'WAKTU_HABIS' : 'GALAT' };
  }
}

// ---------------------------------------------------------------------------
// Putusan
// ---------------------------------------------------------------------------

export interface KlaimRadar {
  /** Tautan sumber yang diklaim memuat informasinya. */
  sumber: string;
  /** Nama-nama yang WAJIB tertulis di sumber (mis. perusahaan DAN kampus yang disponsori). */
  istilahWajib: readonly string[];
  /** `YYYY-MM-DD`; diisi untuk lomba. */
  tenggat?: string;
}

export interface HasilValidasi {
  putusan: Putusan;
  alasan: Alasan[];
  url: string | null;
  bukti: HasilIstilah[];
}

/**
 * Putusan untuk satu klaim, dari sumber yang SUDAH diambil (`sumber`) atau gagal diambil.
 * Dipisah dari `ambilSumber` supaya aturan putusannya bisa diuji tanpa jaringan.
 */
export function putuskan(
  klaim: KlaimRadar,
  sumber: HasilSumber | null,
  hariIni: string,
): HasilValidasi {
  const alasan: Alasan[] = [];
  const cekUrl = periksaUrl(klaim.sumber);
  if ('alasan' in cekUrl)
    return { putusan: 'DITOLAK', alasan: [cekUrl.alasan], url: null, bukti: [] };

  if (klaim.tenggat !== undefined) {
    const t = periksaTenggat(klaim.tenggat, hariIni);
    if (t) alasan.push(t);
  }

  if (!sumber || !sumber.terbuka) {
    if (alasan.length > 0) return { putusan: 'DITOLAK', alasan, url: cekUrl.url, bukti: [] };
    return {
      putusan: 'PERLU_CEK_MANUAL',
      alasan: [
        {
          kode: 'SUMBER_TIDAK_TERBUKA',
          pesan: 'Sumber tidak bisa dibuka otomatis. Buka tautannya dan periksa sendiri.',
        },
      ],
      url: cekUrl.url,
      bukti: [],
    };
  }

  const bukti = klaim.istilahWajib.map((i) => cariIstilah(sumber.teks, i));
  for (const b of bukti) {
    if (!b.ditemukan)
      alasan.push({
        kode: 'ISTILAH_TIDAK_DITEMUKAN',
        pesan: `"${b.istilah}" tidak tertulis di sumber.`,
      });
  }
  return { putusan: alasan.length > 0 ? 'DITOLAK' : 'LULUS', alasan, url: cekUrl.url, bukti };
}

/** Mengambil sumber lalu memutuskan. */
export async function validasiKlaim(
  klaim: KlaimRadar,
  hariIni: string,
  ambil?: FetchLike,
): Promise<HasilValidasi> {
  const cek = periksaUrl(klaim.sumber);
  if ('alasan' in cek) return putuskan(klaim, null, hariIni);
  return putuskan(klaim, await ambilSumber(cek.url, ambil), hariIni);
}
