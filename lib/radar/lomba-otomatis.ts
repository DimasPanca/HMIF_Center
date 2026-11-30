/**
 * Radar lomba otomatis (ADR-073). SERVER-ONLY.
 *
 * Mengisi tabel `lomba` periode aktif dengan status KANDIDAT_AI dari internet, tanpa isian manual:
 *   1. infolomba.id — halaman /events disaring peserta Mahasiswa, diurutkan tenggat, per kategori.
 *      Kategori menentukan AKADEMIK (Internal/RnD) atau NON_AKADEMIK (Minat dan Bakat).
 *   2. Devpost — API publik hackathon; hanya yang online (bisa diikuti dari Serang), internasional.
 *   3. Bing News — berita pengumuman lomba; halamannya dibuka server dan tenggat pendaftaran dibaca
 *      dari teksnya. Berita tanpa tenggat yang masih berlaku dibuang.
 * Lomba yang tenggatnya sudah lewat tidak dimasukkan. Lomba yang pernah ditolak pengurus (status
 * DITOLAK) atau sudah ada (nama dinormalkan / tautan sama) tidak dimasukkan lagi.
 * Dijalankan cron harian dan tombol "Cari lomba terbaru".
 */

import { db } from '@/lib/db/client';
import { withServiceContext } from '@/lib/db/with-audit-context';

import { ambilSumber, kunciDuplikat, periksaUrl } from './validator';
import {
  jenisLombaDari,
  judulPengumumanLomba,
  kategoriLombaDari,
  rapikanJudulBerita,
  tanggalAkhirRentang,
  tenggatDariTeks,
  uraiDevpost,
  uraiKartuInfolomba,
} from './urai-lomba';
import { ambilMentah, cariBeritaBing, jeda, petaTerbatas } from './web';

if (typeof window !== 'undefined')
  throw new Error('lib/radar/lomba-otomatis.ts adalah modul server-only.');

/** Kategori infolomba.id yang relevan bagi HMIF: [kode situs, nama, jenis]. */
/** Halaman per kategori lebih dulu (jenisnya pasti), "semua kategori" terakhir sebagai penyapu. */
export const KATEGORI_INFOLOMBA: readonly [string, string, 'AKADEMIK' | 'NON_AKADEMIK'][] = [
  ['9', 'IT', 'AKADEMIK'],
  ['44', 'UI/UX', 'AKADEMIK'],
  ['35', 'Robot', 'AKADEMIK'],
  ['58', 'Statistika/Data', 'AKADEMIK'],
  ['63', 'Inovasi', 'AKADEMIK'],
  ['3', 'Karya Tulis Ilmiah', 'AKADEMIK'],
  ['22', 'Esai', 'AKADEMIK'],
  ['6', 'Bisnis', 'AKADEMIK'],
  ['2', 'Desain', 'AKADEMIK'],
  ['23', 'Debat', 'AKADEMIK'],
  ['5', 'Olahraga', 'NON_AKADEMIK'],
  ['18', 'E-sport', 'NON_AKADEMIK'],
  ['12', 'Seni', 'NON_AKADEMIK'],
  ['4', 'Musik', 'NON_AKADEMIK'],
  ['19', 'Fotografi', 'NON_AKADEMIK'],
  ['20', 'Videografi/Film', 'NON_AKADEMIK'],
  ['', 'Semua kategori', 'AKADEMIK'],
];

/** Kueri Bing News: pengumuman lomba tingkat mahasiswa. */
export const KUERI_BERITA_LOMBA = [
  'pendaftaran lomba mahasiswa nasional',
  'kompetisi mahasiswa tingkat nasional pendaftaran dibuka',
  'hackathon mahasiswa pendaftaran',
  'lomba karya tulis ilmiah mahasiswa pendaftaran',
  'lomba UI UX mahasiswa',
  'lomba esport mahasiswa pendaftaran',
  'turnamen olahraga mahasiswa pendaftaran',
] as const;

interface Calon {
  jenis: 'AKADEMIK' | 'NON_AKADEMIK';
  nama: string;
  kategori: 'Internasional' | 'Nasional';
  bidang: string;
  penyelenggara: string;
  keterangan: string;
  tenggat: string | null;
  tenggat_teks: string;
  tautan: string;
  asal: string;
}

export interface RingkasRadarLomba {
  baru: number;
  ditemukan: number;
  sumberGagal: string[];
}

const MAKS_BARU = 80;
const MAKS_BERITA = 24;

async function dariInfolomba(hariIni: string, gagal: string[]): Promise<Calon[]> {
  const hasil: Calon[] = [];
  for (const [kode, namaKat, jenisKat] of KATEGORI_INFOLOMBA) {
    const url = `https://infolomba.id/events?peserta=5&sort=Deadline${kode ? `&kategori=${kode}` : ''}`;
    const html = await ambilMentah(url);
    if (!html) {
      gagal.push(`infolomba.id (${namaKat})`);
      continue;
    }
    for (const k of uraiKartuInfolomba(html)) {
      const tenggat = tanggalAkhirRentang(k.tanggalTeks);
      if (tenggat && tenggat < hariIni) continue;
      const jenis = kode ? jenisKat : jenisLombaDari(k.nama);
      hasil.push({
        jenis,
        nama: k.nama,
        kategori: kategoriLombaDari(k.nama),
        bidang: kode ? namaKat : '',
        penyelenggara: k.penyelenggara.slice(0, 300),
        keterangan: [k.peserta, k.biaya, k.lokasi].filter(Boolean).join(' · ').slice(0, 3000),
        tenggat,
        tenggat_teks: k.tanggalTeks ? `Periode ${k.tanggalTeks} (infolomba.id)`.slice(0, 200) : '',
        tautan: k.tautan,
        asal: 'infolomba.id',
      });
    }
    await jeda(400);
  }
  return hasil;
}

/** Hackathon online internasional dari Devpost; tenggat minimal 3 hari lagi supaya masih sempat. */
async function dariDevpost(hariIni: string, gagal: string[]): Promise<Calon[]> {
  const batasAwal = new Date(Date.parse(`${hariIni}T00:00:00Z`) + 3 * 86_400_000).toISOString().slice(0, 10);
  const hasil: Calon[] = [];
  for (let hal = 1; hal <= 5; hal++) {
    const mentah = await ambilMentah(
      `https://devpost.com/api/hackathons?status[]=upcoming&status[]=open&order_by=deadline&page=${hal}`,
      'application/json',
    );
    if (!mentah) {
      gagal.push(`Devpost (hal. ${hal})`);
      break;
    }
    let json: unknown = null;
    try {
      json = JSON.parse(mentah);
    } catch {
      gagal.push(`Devpost (hal. ${hal})`);
      break;
    }
    for (const h of uraiDevpost(json)) {
      if (!h.tenggat || h.tenggat < batasAwal) continue;
      hasil.push({
        jenis: 'AKADEMIK',
        nama: h.nama,
        kategori: 'Internasional',
        bidang: h.tema ? `Hackathon · ${h.tema}`.slice(0, 200) : 'Hackathon',
        penyelenggara: h.penyelenggara,
        keterangan: ['Online', h.hadiah && !/^\D*0$/.test(h.hadiah) ? `Hadiah ${h.hadiah}` : ''].filter(Boolean).join(' · '),
        tenggat: h.tenggat,
        tenggat_teks: `Pengumpulan ${h.tanggalTeks} (Devpost)`.slice(0, 200),
        tautan: h.tautan,
        asal: 'devpost.com',
      });
    }
    await jeda(300);
  }
  return hasil;
}

async function dariBerita(hariIni: string, gagal: string[]): Promise<Calon[]> {
  const terlihat = new Set<string>();
  const berita = [];
  for (const q of KUERI_BERITA_LOMBA) {
    const h = await cariBeritaBing(q);
    if (h.length === 0) gagal.push(`Bing News "${q}"`);
    for (const b of h) {
      if (!judulPengumumanLomba(b.judul) || terlihat.has(b.tautan)) continue;
      terlihat.add(b.tautan);
      berita.push(b);
    }
    await jeda(300);
  }
  const dibuka = await petaTerbatas(berita.slice(0, MAKS_BERITA), 4, async (b) => {
    const s = await ambilSumber(b.tautan);
    if (!s.terbuka) return null;
    const tenggat = tenggatDariTeks(s.teks, hariIni);
    if (!tenggat) return null;
    const nama = rapikanJudulBerita(b.judul).slice(0, 300);
    let host = 'berita';
    try {
      host = new URL(b.tautan).hostname.replace(/^www\./, '');
    } catch {
      // biarkan
    }
    const c: Calon = {
      jenis: jenisLombaDari(nama, b.cuplikan),
      nama,
      kategori: kategoriLombaDari(nama),
      bidang: '',
      penyelenggara: '',
      keterangan: b.cuplikan.slice(0, 3000),
      tenggat,
      tenggat_teks: `Tenggat dibaca dari berita ${host}`.slice(0, 200),
      tautan: b.tautan,
      asal: host,
    };
    return c;
  });
  return dibuka.filter((c): c is Calon => c !== null);
}

/** Satu putaran radar lomba. `hariIni` = `YYYY-MM-DD` zona Jakarta. */
export async function jalankanRadarLomba(hariIni: string): Promise<RingkasRadarLomba> {
  const [periode] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  if (!periode) return { baru: 0, ditemukan: 0, sumberGagal: ['Tidak ada periode aktif'] };

  const gagal: string[] = [];
  const [a, b, c] = await Promise.all([
    dariInfolomba(hariIni, gagal),
    dariDevpost(hariIni, gagal),
    dariBerita(hariIni, gagal),
  ]);
  const calon = [...a, ...b, ...c];

  const ada = await db.$queryRaw<{ nama: string; tautan: string }[]>`
    SELECT nama, tautan FROM lomba WHERE periode_id = ${periode.id}::uuid`;
  const kunci = new Set(ada.map((a) => kunciDuplikat(a.nama)));
  const tautan = new Set(ada.map((a) => a.tautan));

  const masuk: Calon[] = [];
  for (const c of calon) {
    const k = kunciDuplikat(c.nama);
    const url = periksaUrl(c.tautan);
    if (!k || 'alasan' in url || kunci.has(k) || tautan.has(url.url)) continue;
    kunci.add(k);
    tautan.add(url.url);
    masuk.push({ ...c, tautan: url.url });
    if (masuk.length >= MAKS_BARU) break;
  }

  const diambil = new Date().toISOString();
  let baru = 0;
  if (masuk.length > 0) {
    await withServiceContext(async (tx) => {
      for (const c of masuk) {
        const validasi = {
          putusan: 'LULUS',
          alasan: [{ kode: 'OTOMATIS', pesan: `Diambil otomatis dari ${c.asal}. Buka tautannya sebelum disebarkan.` }],
          url: c.tautan,
          bukti: [],
          asal: c.asal,
          diambil,
        };
        const n = await tx.$executeRaw`
          INSERT INTO lomba (periode_id, jenis, nama, kategori, bidang, penyelenggara, keterangan, tenggat, tenggat_teks, tautan, status, validasi)
          VALUES (${periode.id}::uuid, ${c.jenis}, ${c.nama}, ${c.kategori}, ${c.bidang}, ${c.penyelenggara}, ${c.keterangan},
                  ${c.tenggat}::date, ${c.tenggat_teks}, ${c.tautan}, 'KANDIDAT_AI', ${JSON.stringify(validasi)}::jsonb)
          ON CONFLICT DO NOTHING`;
        baru += n;
      }
    });
  }
  return { baru, ditemukan: calon.length, sumberGagal: gagal };
}
