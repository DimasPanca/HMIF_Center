/**
 * Radar lomba otomatis (ADR-073, cakupan diperbarui ADR-076). SERVER-ONLY.
 *
 * Mengisi tabel `lomba` periode aktif dengan status KANDIDAT_AI dari internet, tanpa isian manual:
 *   1. infolomba.id (sumber utama; situs dari akun Instagram @infolomba) — /events disaring peserta
 *      Mahasiswa, urut tenggat, per kategori. Kategori menentukan AKADEMIK atau NON_AKADEMIK.
 *   2. Bing News — berita pengumuman lomba; halamannya dibuka server dan tenggat dibaca dari teksnya.
 * Cakupan (keputusan pemilik 2026-12-01):
 *   - AKADEMIK (Internal, RnD): paling tinggi skala NASIONAL; lomba internasional tidak dimasukkan.
 *   - NON_AKADEMIK (Minat dan Bakat): lomba luring hanya di Banten–Jabodetabek–Bandung (dicek dari
 *     halaman detailnya); e-sport dan lomba yang seluruhnya daring boleh dari mana saja.
 * Lomba yang tenggatnya lewat, pernah ditolak (DITOLAK), atau sudah ada tidak dimasukkan lagi.
 * Dijalankan cron harian dan tombol "Cari lomba terbaru".
 */

import { db } from '@/lib/db/client';
import { withServiceContext } from '@/lib/db/with-audit-context';

import { ambilSumber, htmlKeTeks, kunciDuplikat, periksaUrl } from './validator';
import {
  jenisLombaDari,
  judulPengumumanLomba,
  lombaDikecualikan,
  kategoriLombaDari,
  rapikanJudulBerita,
  tanggalAkhirRentang,
  tenggatDariTeks,
  uraiKartuInfolomba,
  type KartuLomba,
} from './urai-lomba';
import { ambilMentah, cariBeritaBing, jeda, petaTerbatas } from './web';
import { kotaDekat, lombaDaring } from './wilayah';

if (typeof window !== 'undefined')
  throw new Error('lib/radar/lomba-otomatis.ts adalah modul server-only.');

/**
 * Kategori infolomba.id yang relevan bagi HMIF: [kode situs, nama, jenis]. Halaman per kategori lebih
 * dulu (jenisnya pasti), "semua kategori" terakhir sebagai penyapu.
 */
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
  ['41', 'Paper', 'AKADEMIK'],
  ['31', 'Artikel', 'AKADEMIK'],
  ['29', 'Teknik', 'AKADEMIK'],
  ['21', 'Challenge', 'AKADEMIK'],
  ['37', 'Cerdas Cermat', 'AKADEMIK'],
  ['25', 'Infografis', 'AKADEMIK'],
  ['30', 'Poster', 'AKADEMIK'],
  ['5', 'Olahraga', 'NON_AKADEMIK'],
  ['18', 'E-sport', 'NON_AKADEMIK'],
  ['12', 'Seni', 'NON_AKADEMIK'],
  ['4', 'Musik', 'NON_AKADEMIK'],
  ['19', 'Fotografi', 'NON_AKADEMIK'],
  ['20', 'Videografi/Film', 'NON_AKADEMIK'],
  ['', 'Semua kategori', 'AKADEMIK'],
];

/** Kueri Bing News: akademik skala nasional; non-akademik di sekitar Banten (dan e-sport). */
export const KUERI_BERITA_LOMBA: readonly [string, 'AKADEMIK' | 'NON_AKADEMIK'][] = [
  ['pendaftaran lomba mahasiswa tingkat nasional', 'AKADEMIK'],
  ['kompetisi mahasiswa nasional pendaftaran dibuka', 'AKADEMIK'],
  ['hackathon mahasiswa nasional pendaftaran', 'AKADEMIK'],
  ['lomba karya tulis ilmiah mahasiswa nasional pendaftaran', 'AKADEMIK'],
  ['lomba UI UX mahasiswa nasional', 'AKADEMIK'],
  ['turnamen olahraga mahasiswa Banten', 'NON_AKADEMIK'],
  ['turnamen futsal mahasiswa Tangerang Serang', 'NON_AKADEMIK'],
  ['lomba seni mahasiswa Jakarta pendaftaran', 'NON_AKADEMIK'],
  ['turnamen esport mahasiswa pendaftaran', 'NON_AKADEMIK'],
];

interface Calon {
  jenis: 'AKADEMIK' | 'NON_AKADEMIK';
  nama: string;
  kategori: 'Internasional' | 'Nasional' | 'Regional';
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

/**
 * Lomba non-akademik luring harus di wilayah terjangkau: kota dicari di halaman detail infolomba.id.
 * E-sport dan lomba yang seluruhnya daring diterima tanpa syarat wilayah. Mengembalikan kota (atau
 * 'Online'), atau `null` bila tidak memenuhi.
 */
async function wilayahNonAkademik(k: KartuLomba, namaKategori: string): Promise<string | null> {
  if (lombaDaring(k.nama, namaKategori)) return 'Online';
  if (/^online$/i.test(k.lokasi.trim())) return 'Online';
  const html = await ambilMentah(k.tautan);
  if (!html) return null;
  return kotaDekat(htmlKeTeks(html));
}

async function dariInfolomba(hariIni: string, gagal: string[]): Promise<Calon[]> {
  const hasil: Calon[] = [];
  const terlihat = new Set<string>();
  for (const [kode, namaKat, jenisKat] of KATEGORI_INFOLOMBA) {
    const url = `https://infolomba.id/events?peserta=5&sort=Deadline${kode ? `&kategori=${kode}` : ''}`;
    const html = await ambilMentah(url);
    if (!html) {
      gagal.push(`infolomba.id (${namaKat})`);
      continue;
    }
    for (const k of uraiKartuInfolomba(html)) {
      if (terlihat.has(k.tautan)) continue;
      terlihat.add(k.tautan);
      if (lombaDikecualikan(k.nama)) continue;
      const tenggat = tanggalAkhirRentang(k.tanggalTeks);
      if (tenggat && tenggat < hariIni) continue;
      const jenis = kode ? jenisKat : jenisLombaDari(k.nama);
      const kategori = kategoriLombaDari(k.nama);
      if (kategori === 'Internasional') continue;
      let wilayah: string | null = null;
      if (jenis === 'NON_AKADEMIK') {
        wilayah = await wilayahNonAkademik(k, namaKat);
        if (!wilayah) continue;
      }
      hasil.push({
        jenis,
        nama: k.nama,
        kategori: jenis === 'NON_AKADEMIK' && wilayah !== 'Online' ? 'Regional' : 'Nasional',
        bidang: kode ? namaKat : '',
        penyelenggara: k.penyelenggara.slice(0, 300),
        keterangan: [k.peserta, k.biaya, wilayah && wilayah !== 'Online' ? wilayah : k.lokasi]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 3000),
        tenggat,
        tenggat_teks: k.tanggalTeks ? `Periode ${k.tanggalTeks}`.slice(0, 200) : '',
        tautan: k.tautan,
        asal: 'infolomba.id',
      });
    }
    await jeda(400);
  }
  return hasil;
}

async function dariBerita(hariIni: string, gagal: string[]): Promise<Calon[]> {
  const terlihat = new Set<string>();
  const berita: {
    b: Awaited<ReturnType<typeof cariBeritaBing>>[number];
    jenis: 'AKADEMIK' | 'NON_AKADEMIK';
  }[] = [];
  for (const [q, jenis] of KUERI_BERITA_LOMBA) {
    const h = await cariBeritaBing(q);
    if (h.length === 0) gagal.push(`Bing News "${q}"`);
    for (const b of h) {
      if (!judulPengumumanLomba(b.judul) || lombaDikecualikan(b.judul) || terlihat.has(b.tautan))
        continue;
      terlihat.add(b.tautan);
      berita.push({ b, jenis });
    }
    await jeda(300);
  }
  const dibuka = await petaTerbatas(berita.slice(0, MAKS_BERITA), 4, async ({ b }) => {
    const s = await ambilSumber(b.tautan);
    if (!s.terbuka) return null;
    const tenggat = tenggatDariTeks(s.teks, hariIni);
    if (!tenggat) return null;
    const nama = rapikanJudulBerita(b.judul).slice(0, 300);
    if (kategoriLombaDari(nama, b.cuplikan) === 'Internasional') return null;
    const jenis = jenisLombaDari(nama, b.cuplikan);
    let wilayah: string | null = null;
    if (jenis === 'NON_AKADEMIK') {
      wilayah = lombaDaring(nama, s.teks.slice(0, 3000)) ? 'Online' : kotaDekat(s.teks);
      if (!wilayah) return null;
    }
    let host = 'berita';
    try {
      host = new URL(b.tautan).hostname.replace(/^www\./, '');
    } catch {
      // biarkan
    }
    const c: Calon = {
      jenis,
      nama,
      kategori: jenis === 'NON_AKADEMIK' && wilayah !== 'Online' ? 'Regional' : 'Nasional',
      bidang: '',
      penyelenggara: '',
      keterangan: [wilayah && wilayah !== 'Online' ? wilayah : '', b.cuplikan]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 3000),
      tenggat,
      tenggat_teks: '',
      tautan: b.tautan,
      asal: host,
    };
    return c;
  });
  return dibuka.filter((c): c is Calon => c !== null);
}

/** Satu putaran radar lomba. `hariIni` = `YYYY-MM-DD` zona Jakarta. */
export async function jalankanRadarLomba(hariIni: string): Promise<RingkasRadarLomba> {
  const [periode] = await db.$queryRaw<
    { id: string }[]
  >`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  if (!periode) return { baru: 0, ditemukan: 0, sumberGagal: ['Tidak ada periode aktif'] };

  const gagal: string[] = [];
  const [a, b] = await Promise.all([dariInfolomba(hariIni, gagal), dariBerita(hariIni, gagal)]);
  const calon = [...a, ...b];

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
    await withServiceContext(
      async (tx) => {
        for (const c of masuk) {
          const validasi = {
            putusan: 'LULUS',
            alasan: [{ kode: 'OTOMATIS', pesan: `Data otomatis dari ${c.asal}.` }],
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
      },
      { timeout: 60_000 },
    );
  }
  return { baru, ditemukan: calon.length, sumberGagal: gagal };
}
