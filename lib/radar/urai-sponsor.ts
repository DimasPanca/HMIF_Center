/**
 * Pengurai bukti sponsor / company visit dari teks berita (ADR-075). Modul MURNI, diuji unit.
 *
 * Satu temuan = (perusahaan, kampus) yang tertulis di halaman yang sama dengan kata sponsor atau
 * kunjungan industri di dekat nama perusahaan. Perusahaan hanya diterima bila berbentuk "PT …" atau
 * merek korporat yang dikenal, supaya himpunan, kementerian, atau media tidak ikut terbaca.
 */

export interface TemuanSponsor {
  perusahaan: string;
  kampus: string;
  jenis: 'SPONSOR' | 'COMVIS';
  /** Kalimat di sekitar nama perusahaan, untuk ditunjukkan sebagai bukti. */
  kutipan: string;
  /**
   * Bukti kuat: nama perusahaan muncul paling jauh 100 karakter setelah kata kunci di kalimat yang
   * sama, dan nama kampus disebut paling jauh 600 karakter dari kata kunci. Yang tidak kuat tetap
   * disimpan tetapi perlu dicek pengurus sebelum berlaku.
   */
  kuat: boolean;
}

// Sengaja ketat: kerja sama/MoU antara kampus dan perusahaan BUKAN bukti sponsor, dan "powered by"
// hampir selalu footer situs berita (penerbitnya sendiri).
const KATA_SPONSOR =
  /disponsori|sponsor(?:ship|ed by)?|didukung(?: penuh)? oleh|dukungan(?: penuh)? dari|disokong|supported by|official partner|mitra resmi/gi;

/** Teks footer/kebijakan situs: temuan di sekitarnya diabaikan. */
const FOOTER = /copyright|hak cipta|privacy policy|kebijakan privasi|pedoman media siber|redaksi|disclaimer|all rights reserved/i;
const KATA_COMVIS = /company visit|kunjungan industri|kunjungan ke kantor|berkunjung ke kantor|industrial visit|visit ke/gi;

/** Merek korporat yang lazim mensponsori atau menerima kunjungan mahasiswa (tanpa awalan PT). */
const MEREK = [
  'Telkom Indonesia', 'Telkomsel', 'Indosat Ooredoo Hutchison', 'Indosat', 'XL Axiata', 'XLSMART', 'Smartfren',
  'Bank Mandiri', 'Bank Rakyat Indonesia', 'BRI', 'Bank Negara Indonesia', 'BNI', 'Bank Central Asia', 'BCA',
  // Singkatan dan kata umum yang ambigu (BSI = juga kampus BSI, Dana/Jago/Wings = kata biasa, HP = ponsel)
  // sengaja tidak dimasukkan.
  'Bank Syariah Indonesia', 'Bank BTN', 'CIMB Niaga', 'Bank Danamon', 'Bank Jago', 'Bank Neo Commerce',
  'Pertamina', 'PLN', 'Astra International', 'Indofood', 'Unilever', 'Djarum', 'Gudang Garam',
  'Sampoerna', 'Mayora', 'Kalbe Farma', 'Pegadaian', 'Krakatau Steel', 'Chandra Asri',
  'GoTo', 'Gojek', 'Tokopedia', 'Shopee', 'Sea Group', 'Traveloka', 'Bukalapak', 'Blibli', 'tiket.com',
  'LinkAja', 'Xendit', 'Midtrans', 'Ruangguru', 'Zenius', 'Dicoding', 'Bibit.id', 'Ajaib',
  'Google', 'Microsoft', 'Amazon Web Services', 'AWS', 'IBM', 'Oracle', 'Cisco', 'Intel',
  'NVIDIA', 'Huawei', 'Samsung', 'Oppo', 'Xiaomi', 'Lenovo', 'Asus', 'Acer', 'Dell',
  'Alibaba Cloud', 'Tencent', 'ByteDance', 'TikTok', 'Biznet', 'IndiHome', 'Moladin', 'eFishery', 'Kredivo',
  'Akulaku', 'GoPay', 'Mekari', 'Majoo', 'Koinworks', 'Investree',
];

const KAMPUS_SINGKAT: Record<string, string> = {
  UI: 'Universitas Indonesia', ITB: 'Institut Teknologi Bandung', UGM: 'Universitas Gadjah Mada',
  ITS: 'Institut Teknologi Sepuluh Nopember', IPB: 'IPB University', UNAIR: 'Universitas Airlangga',
  UNPAD: 'Universitas Padjadjaran', UNDIP: 'Universitas Diponegoro', UB: 'Universitas Brawijaya',
  UNS: 'Universitas Sebelas Maret', UNY: 'Universitas Negeri Yogyakarta', UPI: 'Universitas Pendidikan Indonesia',
  UNJ: 'Universitas Negeri Jakarta', UNESA: 'Universitas Negeri Surabaya', UNHAS: 'Universitas Hasanuddin',
  USU: 'Universitas Sumatera Utara', UNAND: 'Universitas Andalas', UNSRI: 'Universitas Sriwijaya',
  UNUD: 'Universitas Udayana', UMY: 'Universitas Muhammadiyah Yogyakarta', UMM: 'Universitas Muhammadiyah Malang',
  UII: 'Universitas Islam Indonesia', BINUS: 'Universitas Bina Nusantara', PENS: 'Politeknik Elektronika Negeri Surabaya',
  PNJ: 'Politeknik Negeri Jakarta', POLBAN: 'Politeknik Negeri Bandung', UPNVJ: 'UPN Veteran Jakarta',
};

/** Kampus sendiri tidak dihitung sebagai "kampus lain". */
const KAMPUS_SENDIRI = /sultan ageng tirtayasa|untirta/i;

const POLA_KAMPUS =
  /\b(Universitas|Institut|Politeknik|Sekolah Tinggi|STMIK|STIKOM|UIN|IAIN|STAIN|UPN|Telkom University|President University|Binus University)(?:\s+(?:[A-Z][\w'.-]*|of|dan|&)){0,5}/g;

const BUANG_AKHIR = /\s+(?:dan|serta|yang|untuk|di|ke|pada|dalam|of|dan|&)$/;

function rapikanNama(n: string): string {
  let s = n.replace(/\s+/g, ' ').trim().replace(/[.,;:)]+$/, '');
  while (BUANG_AKHIR.test(s)) s = s.replace(BUANG_AKHIR, '');
  return s;
}

/** Nama kampus lain yang tertulis di teks, terbanyak disebut lebih dulu. */
export function kampusDiTeks(teks: string): string[] {
  const hitung = new Map<string, number>();
  const tambah = (nama: string) => {
    const n = rapikanNama(nama);
    if (n.split(' ').length < 2 && !/University$/.test(n)) return;
    if (KAMPUS_SENDIRI.test(n)) return;
    hitung.set(n, (hitung.get(n) ?? 0) + 1);
  };
  for (const m of teks.matchAll(POLA_KAMPUS)) tambah(m[0]);
  for (const [singkat, lengkap] of Object.entries(KAMPUS_SINGKAT)) {
    const re = new RegExp(`\\b${singkat}\\b`, 'g');
    const n = (teks.match(re) ?? []).length;
    if (n > 0 && !teks.includes(lengkap)) hitung.set(singkat, (hitung.get(singkat) ?? 0) + n);
  }
  // Judul berhuruf besar tiap kata membuat nama kelebihan kata ("Universitas X Jembatani Mahasiswa"):
  // gabungkan ke nama terpendek yang menjadi awalannya.
  const nama = [...hitung.keys()].sort((a, b) => a.length - b.length);
  for (const panjang of nama) {
    const pendek = nama.find((p) => p !== panjang && panjang.startsWith(`${p} `) && hitung.has(p));
    if (pendek && hitung.has(panjang)) {
      hitung.set(pendek, hitung.get(pendek)! + hitung.get(panjang)!);
      hitung.delete(panjang);
    }
  }
  return [...hitung.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

const POLA_PT = /\bPT\.?\s+(?:[A-Z][\w&'.-]*|\(Persero\)|Tbk\.?)(?:\s+(?:[A-Z][\w&'.-]*|\(Persero\)|Tbk\.?|&)){0,6}/g;

const KATA_NAVIGASI = /^(home|beranda|berita|news|login|menu|search|cari|kategori|terkini|populer)$/i;

/**
 * "PT …" dipotong supaya teks menu situs tidak ikut: berhenti di kata navigasi, dan bila nama dimulai
 * huruf campuran, berhenti di kata HURUF BESAR SEMUA (judul situs). Paling banyak 5 kata setelah PT.
 */
export function potongNamaPt(mentah: string): string | null {
  const kata = rapikanNama(mentah).replace(/^PT\.?\s+/, '').split(' ');
  const semuaBesar = (w: string) => w.length >= 4 && /^[A-Z0-9&.-]+$/.test(w);
  const awalBesar = semuaBesar(kata[0] ?? '');
  const ambil: string[] = [];
  for (const w of kata) {
    if (KATA_NAVIGASI.test(w)) break;
    if (!awalBesar && ambil.length > 0 && semuaBesar(w) && !/^(Tbk|TBK)\.?$/.test(w)) break;
    ambil.push(w);
    if (ambil.length >= 5) break;
  }
  const nama = rapikanNama(ambil.join(' '));
  return nama ? `PT ${nama}` : null;
}

/** Perusahaan di jendela teks beserta posisinya: "PT …" atau merek yang dikenal (peka huruf besar). */
function perusahaanDi(jendela: string): { nama: string; posisi: number }[] {
  const hasil: { nama: string; posisi: number }[] = [];
  for (const m of jendela.matchAll(POLA_PT)) {
    const n = potongNamaPt(m[0]);
    if (n && n.split(' ').length >= 2) hasil.push({ nama: n, posisi: m.index! });
  }
  for (const merek of MEREK) {
    const re = new RegExp(`(?<![\\w-])${merek.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);
    const m = re.exec(jendela);
    if (m && !hasil.some((h) => h.nama.includes(merek))) hasil.push({ nama: merek, posisi: m.index });
  }
  return hasil;
}

const kutip = (teks: string, posisi: number) =>
  teks.slice(Math.max(0, posisi - 140), posisi + 200).replace(/\s+/g, ' ').trim();

/**
 * Temuan dari satu halaman. Perusahaan diambil dari kalimat yang memuat kata sponsor/kunjungan
 * (mulai kata kunci, paling jauh 220 karakter); kampus = kampus lain yang paling sering disebut di
 * halaman itu. Halaman tanpa kampus lain tidak menghasilkan apa-apa; teks footer situs diabaikan.
 */
export function ekstrakSponsor(teks: string): TemuanSponsor[] {
  const kampus = kampusDiTeks(teks)[0];
  if (!kampus) return [];
  const posKampus = [...teks.matchAll(new RegExp(kampus.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))].map(
    (m) => m.index!,
  );
  const hasil = new Map<string, TemuanSponsor>();
  const pindai = (re: RegExp, jenis: TemuanSponsor['jenis']) => {
    for (const m of teks.matchAll(re)) {
      const awal = m.index!;
      if (FOOTER.test(teks.slice(Math.max(0, awal - 300), awal + 300))) continue;
      const mentah = teks.slice(awal, awal + 220);
      // Satu kalimat saja: berhenti di titik yang diikuti spasi dan huruf besar.
      const akhirKalimat = mentah.search(/\.\s+[A-Z]/);
      const jendela = akhirKalimat > 0 ? mentah.slice(0, akhirKalimat + 1) : mentah;
      const kampusDekat = posKampus.some((p) => Math.abs(p - awal) <= 600);
      for (const p of perusahaanDi(jendela)) {
        const kunci = `${jenis}:${p.nama.toLowerCase()}`;
        const kuat = p.posisi <= 100 && kampusDekat;
        const lama = hasil.get(kunci);
        if (!lama || (kuat && !lama.kuat))
          hasil.set(kunci, {
            perusahaan: p.nama.slice(0, 200),
            kampus: kampus.slice(0, 200),
            jenis,
            kutipan: kutip(teks, awal),
            kuat,
          });
      }
    }
  };
  pindai(KATA_SPONSOR, 'SPONSOR');
  pindai(KATA_COMVIS, 'COMVIS');
  return [...hasil.values()];
}

/** Perusahaan yang namanya sama dengan situs penerbit berita (mis. "PT Habar Balangan" di habarbalangan.com). */
export function perusahaanPenerbit(perusahaan: string, tautan: string): boolean {
  let host = '';
  try {
    host = new URL(tautan).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return false;
  }
  const inti = perusahaan
    .replace(/^PT\s+/i, '')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^(tbk|persero|digital|media|indonesia|group|grup)$/.test(w));
  const gabung = inti.join('');
  return gabung.length >= 5 && (host.includes(gabung) || inti.some((w) => w.length >= 6 && host.startsWith(w)));
}
