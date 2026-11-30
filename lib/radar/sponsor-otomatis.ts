/**
 * Radar bukti sponsor dan company visit (ADR-075). SERVER-ONLY.
 *
 * Mencari berita (Bing News, kueri tetap) tentang acara mahasiswa kampus lain yang disponsori atau
 * mengunjungi perusahaan. Server membuka setiap halaman (`ambilSumber`), lalu `ekstrakSponsor`
 * mengambil pasangan (perusahaan, kampus) yang tertulis di halaman itu dekat kata sponsor/kunjungan.
 * Setiap temuan diperiksa sekali lagi dengan `cariIstilah`: nama perusahaan DAN nama kampus wajib
 * tertulis di halaman; perusahaan penerbit berita dan teks footer dibuang. Bukti KUAT (perusahaan tepat
 * setelah kata sponsor, kampus di dekatnya) disimpan LULUS (dicek server); bukti lemah disimpan
 * PERLU_CEK_MANUAL sampai pengurus menekan "Sudah saya cek". Perusahaan yang belum ada dibuat dengan
 * `asal = 'KANDIDAT_AI'`.
 *
 * Aturan tampil tetap `sponsorSah`: rekomendasi sponsor hanya untuk mitra yang punya bukti SPONSOR
 * LULUS (server) atau TERVERIFIKASI (pengurus). Perusahaan yang ditolak pengurus (`asal = 'DITOLAK'`)
 * tidak diberi bukti baru dan tidak dimunculkan lagi.
 */

import { db } from '@/lib/db/client';
import { withServiceContext } from '@/lib/db/with-audit-context';

import { ekstrakSponsor, perusahaanPenerbit, type TemuanSponsor } from './urai-sponsor';
import { ambilSumber, cariIstilah, kunciDuplikat } from './validator';
import { cariBeritaBing, jeda, petaTerbatas } from './web';

if (typeof window !== 'undefined')
  throw new Error('lib/radar/sponsor-otomatis.ts adalah modul server-only.');

export const KUERI_SPONSOR = [
  'disponsori PT acara mahasiswa universitas',
  'sponsor lomba mahasiswa universitas',
  'didukung oleh PT seminar nasional mahasiswa',
  'hackathon mahasiswa didukung oleh',
  'festival teknologi mahasiswa sponsor',
  'himpunan mahasiswa informatika sponsor',
  'company visit mahasiswa informatika',
  'kunjungan industri mahasiswa informatika',
  'kunjungan industri mahasiswa teknik ke PT',
  'company visit mahasiswa ke kantor',
] as const;

export interface RingkasRadarSponsor {
  berita: number;
  dibuka: number;
  buktiBaru: number;
  perusahaanBaru: number;
  sumberGagal: string[];
}

const MAKS_BERITA = 60;

interface TemuanBerhalaman extends TemuanSponsor {
  tautan: string;
  kutipanPerusahaan: string | null;
  kutipanKampus: string | null;
}

export async function jalankanRadarSponsor(): Promise<RingkasRadarSponsor> {
  const gagal: string[] = [];
  const [periode] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  if (!periode) return { berita: 0, dibuka: 0, buktiBaru: 0, perusahaanBaru: 0, sumberGagal: ['Tidak ada periode aktif'] };

  const peta = new Map<string, { judul: string; tautan: string }>();
  for (const q of KUERI_SPONSOR) {
    const h = await cariBeritaBing(q);
    if (h.length === 0) gagal.push(`Bing News "${q}"`);
    for (const b of h) if (!peta.has(b.tautan)) peta.set(b.tautan, b);
    await jeda(300);
  }
  // Tautan yang sudah pernah jadi bukti tidak dibuka lagi.
  const sudah = new Set(
    (await db.$queryRaw<{ tautan: string }[]>`
      SELECT b.tautan FROM bukti_kampus b JOIN mitra_perusahaan m ON m.id = b.mitra_id
      WHERE m.periode_id = ${periode.id}::uuid`).map((r) => r.tautan),
  );
  const antre = [...peta.values()].filter((b) => !sudah.has(b.tautan)).slice(0, MAKS_BERITA);

  let dibuka = 0;
  const temuan = (
    await petaTerbatas(antre, 5, async (b): Promise<TemuanBerhalaman[]> => {
      const s = await ambilSumber(b.tautan);
      if (!s.terbuka) return [];
      dibuka++;
      return ekstrakSponsor(s.teks).flatMap((t) => {
        if (perusahaanPenerbit(t.perusahaan, b.tautan)) return [];
        const p = cariIstilah(s.teks, t.perusahaan);
        const k = cariIstilah(s.teks, t.kampus);
        return p.ditemukan && k.ditemukan
          ? [{ ...t, tautan: b.tautan, kutipanPerusahaan: p.kutipan ?? null, kutipanKampus: k.kutipan ?? null }]
          : [];
      });
    })
  ).flat();

  let buktiBaru = 0;
  let perusahaanBaru = 0;
  if (temuan.length > 0) {
    const mitra = await db.$queryRaw<{ id: string; nama: string; asal: string }[]>`
      SELECT id::text, nama, asal FROM mitra_perusahaan WHERE periode_id = ${periode.id}::uuid`;
    const perKunci = new Map(mitra.map((m) => [kunciDuplikat(m.nama), m]));
    const dicek = new Date().toISOString();
    await withServiceContext(async (tx) => {
      for (const t of temuan) {
        const kunci = kunciDuplikat(t.perusahaan);
        if (!kunci) continue;
        let m = perKunci.get(kunci);
        if (m?.asal === 'DITOLAK') continue;
        if (!m) {
          const [baru] = await tx.$queryRaw<{ id: string }[]>`
            INSERT INTO mitra_perusahaan (periode_id, nama, catatan, status, untuk_comvis, untuk_sponsor, asal)
            VALUES (${periode.id}::uuid, ${t.perusahaan}, 'Ditemukan radar otomatis dari berita kampus lain.', 'REKOMENDASI',
                    ${t.jenis === 'COMVIS'}, ${t.jenis === 'SPONSOR'}, 'KANDIDAT_AI')
            ON CONFLICT DO NOTHING
            RETURNING id::text`;
          if (!baru) continue;
          m = { id: baru.id, nama: t.perusahaan, asal: 'KANDIDAT_AI' };
          perKunci.set(kunci, m);
          perusahaanBaru++;
        } else if (t.jenis === 'SPONSOR') {
          await tx.$executeRaw`UPDATE mitra_perusahaan SET untuk_sponsor = true WHERE id = ${m.id}::uuid AND NOT untuk_sponsor`;
        } else {
          await tx.$executeRaw`UPDATE mitra_perusahaan SET untuk_comvis = true WHERE id = ${m.id}::uuid AND NOT untuk_comvis`;
        }
        const ada = await tx.$queryRaw<{ n: number }[]>`
          SELECT count(*)::int AS n FROM bukti_kampus WHERE mitra_id = ${m.id}::uuid AND jenis = ${t.jenis} AND tautan = ${t.tautan}`;
        if (ada[0]!.n > 0) continue;
        // Bukti kuat berlaku langsung (LULUS, dicek server); yang lemah menunggu konfirmasi pengurus.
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
          dicek,
        };
        await tx.$executeRaw`
          INSERT INTO bukti_kampus (mitra_id, jenis, kampus, keterangan, tautan, status, validasi)
          VALUES (${m.id}::uuid, ${t.jenis}, ${t.kampus},
                  ${t.kuat ? 'Ditemukan radar otomatis; halaman dicek server.' : 'Ditemukan radar otomatis; perlu dicek pengurus.'},
                  ${t.tautan}, ${status}, ${JSON.stringify(validasi)}::jsonb)`;
        buktiBaru++;
      }
    });
  }
  return { berita: peta.size, dibuka, buktiBaru, perusahaanBaru, sumberGagal: gagal };
}
