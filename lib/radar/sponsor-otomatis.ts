/**
 * Radar bukti sponsor dan company visit (ADR-075, sumber dan wilayah diperbarui ADR-076). SERVER-ONLY.
 *
 * Sumber:
 *   1. Situs kampus dan himpunan di Jakarta–Banten–Bandung (fitur cari WordPress lewat feed,
 *      `?s=<kata>&feed=rss2`): tulisan tentang sponsor dan company visit. Kampusnya pasti (situs itu
 *      sendiri), sehingga yang dicari hanya perusahaannya.
 *   2. Bing News dengan kueri tetap, diarahkan ke Jakarta/Banten/Bandung.
 * Server membuka setiap halaman (`ambilSumber`); `ekstrakSponsor` mengambil perusahaan yang tertulis
 * dekat kata sponsor/kunjungan; `cariIstilah` memastikan nama perusahaan dan kampus tertulis di sana.
 * Perusahaan penerbit berita dan teks footer dibuang. Bukti KUAT disimpan LULUS (dicek server); bukti
 * lemah PERLU_CEK_MANUAL sampai pengurus menekan "Sudah saya cek".
 *
 * Wilayah: perusahaan hanya disimpan bila terjangkau — kota Banten–Jabodetabek–Bandung tertulis di
 * sekitar namanya, merek dikenal (kantor pusat Jakarta/Bandung), atau tulisan berasal dari situs
 * kampus di wilayah itu. Kota disimpan di `mitra_perusahaan.lokasi`; tampilan mendahulukan Jakarta.
 *
 * Tautan yang sudah dibuka dicatat di `radar_dicek` (migrasi 063) dan tidak dibuka lagi 60 hari.
 * Aturan tampil tetap `sponsorSah`. Perusahaan yang ditolak pengurus (`asal = 'DITOLAK'`) dilewati.
 */

import { db } from '@/lib/db/client';
import { withServiceContext } from '@/lib/db/with-audit-context';

import { uraiRss } from './rss';
import { ekstrakSponsor, KOTA_JAUH, kotaMerek, kunciSama, perusahaanPenerbit, type TemuanSponsor } from './urai-sponsor';
import { rapikanJudulBerita } from './urai-lomba';
import { ambilSumber, cariIstilah, kunciDuplikat } from './validator';
import { ambilMentah, cariBeritaBing, jeda, petaTerbatas } from './web';
import { kotaDekat } from './wilayah';

if (typeof window !== 'undefined')
  throw new Error('lib/radar/sponsor-otomatis.ts adalah modul server-only.');

/**
 * Situs kampus/himpunan di wilayah terjangkau yang fitur cari feed-nya terbuka untuk server (uji
 * 2026-12-01). Untar, Esa Unggul, Raharja, dan Unpad menolak klien otomatis (403) sehingga tidak dipakai.
 */
export const SUMBER_KAMPUS: readonly { kampus: string; kota: string; url: string }[] = [
  { kampus: 'Universitas Bina Nusantara', kota: 'Jakarta', url: 'https://student-activity.binus.ac.id/himti' },
  { kampus: 'Universitas Bina Nusantara', kota: 'Jakarta', url: 'https://binus.ac.id' },
  { kampus: 'Universitas Multimedia Nusantara', kota: 'Tangerang', url: 'https://www.umn.ac.id' },
  { kampus: 'Universitas Pelita Harapan', kota: 'Tangerang', url: 'https://www.uph.edu' },
  { kampus: 'Telkom University', kota: 'Bandung', url: 'https://telkomuniversity.ac.id' },
  { kampus: 'Politeknik Negeri Bandung', kota: 'Bandung', url: 'https://www.polban.ac.id' },
];
const KATA_CARI_KAMPUS = ['sponsor', 'company visit', 'kunjungan industri'] as const;

export const KUERI_SPONSOR = [
  'sponsor acara mahasiswa Jakarta',
  'disponsori PT acara mahasiswa Jakarta',
  'didukung oleh PT seminar nasional mahasiswa Jakarta',
  'sponsor lomba mahasiswa Bandung',
  'sponsor acara mahasiswa Tangerang Banten',
  'himpunan mahasiswa informatika sponsor',
  'company visit mahasiswa informatika Jakarta',
  'kunjungan industri mahasiswa informatika Jakarta',
  'kunjungan industri mahasiswa Tangerang',
  'company visit mahasiswa Bandung',
] as const;

export interface RingkasRadarSponsor {
  berita: number;
  dibuka: number;
  buktiBaru: number;
  perusahaanBaru: number;
  sumberGagal: string[];
}

const MAKS_BUKA = 70;
const HARI_ULANG = 60;

interface Antre {
  judul: string;
  tautan: string;
  kampus?: string;
  kota?: string;
}

interface TemuanBerhalaman extends TemuanSponsor {
  tautan: string;
  judul: string;
  kota: string;
  kutipanKampus: string | null;
}

async function antreKampus(gagal: string[]): Promise<Antre[]> {
  const hasil: Antre[] = [];
  for (const s of SUMBER_KAMPUS) {
    let ada = false;
    for (const kata of KATA_CARI_KAMPUS) {
      const xml = await ambilMentah(
        `${s.url}/?s=${encodeURIComponent(kata)}&feed=rss2`,
        'application/rss+xml, application/xml, text/xml',
      );
      if (!xml) continue;
      ada = true;
      for (const b of uraiRss(xml, s.kampus)) hasil.push({ judul: b.judul, tautan: b.tautan, kampus: s.kampus, kota: s.kota });
      await jeda(250);
    }
    if (!ada) gagal.push(s.kampus);
  }
  return hasil;
}

async function antreBerita(gagal: string[]): Promise<Antre[]> {
  const hasil: Antre[] = [];
  for (const q of KUERI_SPONSOR) {
    const h = await cariBeritaBing(q);
    if (h.length === 0) gagal.push(`Bing News "${q}"`);
    for (const b of h) hasil.push({ judul: b.judul, tautan: b.tautan });
    await jeda(300);
  }
  return hasil;
}

/** Judul yang menjanjikan dibuka lebih dulu. */
const skorJudul = (j: string) =>
  /sponsor|company visit|kunjungan industri|didukung|kolaborasi|kerja ?sama|visit/i.test(j) ? 0 : 1;

export async function jalankanRadarSponsor(): Promise<RingkasRadarSponsor> {
  const gagal: string[] = [];
  const [periode] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  if (!periode) return { berita: 0, dibuka: 0, buktiBaru: 0, perusahaanBaru: 0, sumberGagal: ['Tidak ada periode aktif'] };

  const [kampus, berita] = await Promise.all([antreKampus(gagal), antreBerita(gagal)]);
  const peta = new Map<string, Antre>();
  for (const a of [...kampus, ...berita]) if (!peta.has(a.tautan)) peta.set(a.tautan, a);

  const dicek = new Set(
    (await db.$queryRaw<{ tautan: string }[]>`
      SELECT tautan FROM radar_dicek WHERE jenis = 'SPONSOR' AND dicek_at > now() - make_interval(days => ${HARI_ULANG}::int)
      UNION
      SELECT b.tautan FROM bukti_kampus b JOIN mitra_perusahaan m ON m.id = b.mitra_id WHERE m.periode_id = ${periode.id}::uuid`).map(
      (r) => r.tautan,
    ),
  );
  const antre = [...peta.values()]
    .filter((a) => !dicek.has(a.tautan))
    .sort((a, b) => skorJudul(a.judul) - skorJudul(b.judul))
    .slice(0, MAKS_BUKA);

  const dibukaTautan: { tautan: string; temuan: number }[] = [];
  const temuan = (
    await petaTerbatas(antre, 5, async (a): Promise<TemuanBerhalaman[]> => {
      const s = await ambilSumber(a.tautan);
      if (!s.terbuka) return [];
      const hasil = ekstrakSponsor(s.teks, a.kampus).flatMap((t) => {
        if (perusahaanPenerbit(t.perusahaan, a.tautan)) return [];
        const p = cariIstilah(s.teks, t.perusahaan);
        const k = cariIstilah(s.teks, t.kampus);
        // Situs kampus kadang menulis nama kampusnya disingkat; kampusnya sudah pasti dari sumber.
        if (!p.ditemukan || (!a.kampus && !k.ditemukan) || KOTA_JAUH.test(t.perusahaan)) return [];
        const sekitar = s.teks.slice(Math.max(0, t.posisi - 300), t.posisi + 300);
        // Kota di sekitar nama; tanpa itu merek dikenal; tanpa itu kota kampus sumber, kecuali kota jauh disebut.
        const dekat = kotaDekat(sekitar);
        const kota = dekat ?? kotaMerek(t.perusahaan) ?? (KOTA_JAUH.test(`${sekitar} ${t.perusahaan} ${a.judul}`) ? null : (a.kota ?? null));
        if (!kota) return [];
        return [{ ...t, tautan: a.tautan, judul: rapikanJudulBerita(a.judul), kota, kutipanKampus: k.kutipan ?? null }];
      });
      dibukaTautan.push({ tautan: a.tautan, temuan: hasil.length });
      return hasil;
    })
  ).flat();

  let buktiBaru = 0;
  let perusahaanBaru = 0;
  const mitra = await db.$queryRaw<{ id: string; nama: string; asal: string; lokasi: string }[]>`
    SELECT id::text, nama, asal, lokasi FROM mitra_perusahaan WHERE periode_id = ${periode.id}::uuid`;
  const perKunci = new Map(mitra.map((m) => [kunciDuplikat(m.nama), m]));
  const waktu = new Date().toISOString();
  // Satu pernyataan untuk semua tautan (bukan per baris): transaksi tetap pendek ke DB jarak jauh.
  if (dibukaTautan.length > 0) {
    await db.$executeRaw`
      INSERT INTO radar_dicek (tautan, jenis, temuan)
      SELECT t, 'SPONSOR', n FROM UNNEST(${dibukaTautan.map((d) => d.tautan)}::text[], ${dibukaTautan.map((d) => d.temuan)}::int[]) AS x(t, n)
      ON CONFLICT (tautan) DO UPDATE SET temuan = EXCLUDED.temuan, dicek_at = now()`;
  }
  await withServiceContext(async (tx) => {
    for (const t of temuan) {
      const kunci = kunciDuplikat(t.perusahaan);
      if (!kunci) continue;
      let m = perKunci.get(kunci) ?? [...perKunci.entries()].find(([k]) => kunciSama(k, kunci))?.[1];
      if (m?.asal === 'DITOLAK') continue;
      if (!m) {
        const [baru] = await tx.$queryRaw<{ id: string }[]>`
          INSERT INTO mitra_perusahaan (periode_id, nama, lokasi, status, untuk_comvis, untuk_sponsor, asal)
          VALUES (${periode.id}::uuid, ${t.perusahaan}, ${t.kota}, 'REKOMENDASI',
                  ${t.jenis === 'COMVIS'}, ${t.jenis === 'SPONSOR'}, 'KANDIDAT_AI')
          ON CONFLICT DO NOTHING
          RETURNING id::text`;
        if (!baru) continue;
        m = { id: baru.id, nama: t.perusahaan, asal: 'KANDIDAT_AI', lokasi: t.kota };
        perKunci.set(kunci, m);
        perusahaanBaru++;
      } else {
        await tx.$executeRaw`
          UPDATE mitra_perusahaan
          SET untuk_sponsor = untuk_sponsor OR ${t.jenis === 'SPONSOR'},
              untuk_comvis = untuk_comvis OR ${t.jenis === 'COMVIS'},
              lokasi = CASE WHEN lokasi = '' THEN ${t.kota} ELSE lokasi END
          WHERE id = ${m.id}::uuid`;
      }
      const ada = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM bukti_kampus WHERE mitra_id = ${m.id}::uuid AND jenis = ${t.jenis} AND tautan = ${t.tautan}`;
      if (ada[0]!.n > 0) continue;
      const status = t.kuat ? 'LULUS' : 'PERLU_CEK_MANUAL';
      const validasi = {
        putusan: status,
        alasan: t.kuat
          ? []
          : [{ kode: 'BUKTI_LEMAH', pesan: 'Nama perusahaan tidak tepat setelah kata sponsor/kunjungan. Buka dan pastikan.' }],
        url: t.tautan,
        bukti: [
          { istilah: t.perusahaan, ditemukan: true, kutipan: t.kutipan },
          { istilah: t.kampus, ditemukan: true, kutipan: t.kutipanKampus },
        ],
        asal: 'radar',
        dicek: waktu,
      };
      // Keterangan = judul tulisan sumber (nama acara/kegiatan), bukan catatan teknis radar.
      await tx.$executeRaw`
        INSERT INTO bukti_kampus (mitra_id, jenis, kampus, keterangan, tautan, status, validasi)
        VALUES (${m.id}::uuid, ${t.jenis}, ${t.kampus}, ${t.judul.slice(0, 500)}, ${t.tautan}, ${status},
                ${JSON.stringify(validasi)}::jsonb)`;
      buktiBaru++;
    }
  }, { timeout: 60_000 });
  return { berita: peta.size, dibuka: dibukaTautan.length, buktiBaru, perusahaanBaru, sumberGagal: gagal };
}
