/**
 * Impor caption Instagram dari skrip lokal (ADR-083). SERVER-ONLY.
 *
 * Skrip `scripts/ig-lomba/ambil_ig.py` di laptop pengurus mengirim caption postingan baru; di sini
 * caption dibaca rantai AI Dhana lalu disimpan sebagai `KANDIDAT_AI` seperti radar ADR-073.
 * Caption = teks publik; tidak ada data pribadi yang dikirim ke AI.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

import { tanyaAi, type Penyedia } from '@/lib/dhana/penyedia';

import { instruksiEkstrak, rapikanDraf, untukMahasiswa } from './urai-ekstrak';
import { jenisLombaDari } from './urai-lomba';
import { kunciDuplikat } from './validator';

export const MAKS_POS_PER_KIRIM = 8;
const MAKS_UMUR_HARI = 45;

export const SkemaImporIg = z.object({
  pos: z
    .array(
      z.object({
        akun: z.string().regex(/^[a-z0-9._]{1,30}$/, 'Nama akun tidak sah.'),
        kode: z.string().regex(/^[A-Za-z0-9_-]{5,20}$/, 'Kode postingan tidak sah.'),
        caption: z.string().max(5000),
        waktu: z.iso.datetime({ offset: true }),
      }),
    )
    .min(1)
    .max(MAKS_POS_PER_KIRIM),
});

export type PosIg = z.infer<typeof SkemaImporIg>['pos'][number];

export interface CalonIg {
  jenis: 'AKADEMIK' | 'NON_AKADEMIK';
  nama: string;
  kategori: string;
  bidang: string;
  penyelenggara: string;
  keterangan: string;
  tenggat: string | null;
  tenggat_teks: string;
  tautan: string;
  kode: string;
  akun: string;
  permalink: string;
}

export interface RingkasImporIg {
  baru: number;
  /** Caption bukan info lomba (tanpa kata kunci, AI tidak menemukan nama lomba, atau khusus siswa sekolah). */
  bukanLomba: number;
  /** Sudah ada, terlalu lama, tenggat lewat, atau nama ganda. */
  dilewati: number;
  /** Kode postingan yang gagal dibaca AI: skrip mengirimnya lagi di putaran berikutnya. */
  gagalAi: string[];
}

export interface DepsImporIg {
  sudahAda: (kode: string[]) => Promise<{ kode: Set<string>; nama: Set<string> }>;
  simpan: (calon: CalonIg[]) => Promise<number>;
  rantai?: readonly Penyedia[];
}

export const KATA_LOMBA =
  /lomba|kompetisi|competition|olimpiade|olympiad|hackathon|hackfest|contest|challenge|turnamen|tournament|championship|esai|essay|karya tulis|\bl?kti\b|business plan|\bbpc\b|paper|case study|ideathon|datathon|cup\b|sayembara|debat|debate|pitching|\bpitch\b/i;

export const permalinkIg = (kode: string) => `https://www.instagram.com/p/${kode}/`;

function selisihHari(waktu: string, hariIni: string): number {
  return (Date.parse(`${hariIni}T00:00:00Z`) - Date.parse(waktu)) / 86_400_000;
}

export async function imporCaptionIg(pos: readonly PosIg[], hariIni: string, deps: DepsImporIg): Promise<RingkasImporIg> {
  const r: RingkasImporIg = { baru: 0, bukanLomba: 0, dilewati: 0, gagalAi: [] };
  const ada = await deps.sudahAda(pos.map((p) => p.kode));
  const calon: CalonIg[] = [];

  for (const p of pos) {
    if (ada.kode.has(p.kode) || selisihHari(p.waktu, hariIni) > MAKS_UMUR_HARI) {
      r.dilewati++;
      continue;
    }
    if (!KATA_LOMBA.test(p.caption)) {
      r.bukanLomba++;
      continue;
    }
    const permalink = permalinkIg(p.kode);
    const { hasil } = await tanyaAi(
      instruksiEkstrak(hariIni, jenisLombaDari(p.caption)),
      [{ peran: 'pengguna', teks: `Caption postingan Instagram @${p.akun} (${p.waktu.slice(0, 10)}):\n\n${p.caption}` }],
      { json: true, ...(deps.rantai ? { rantai: deps.rantai } : {}) },
    );
    if (!hasil) {
      r.gagalAi.push(p.kode);
      continue;
    }
    const d = rapikanDraf(hasil.jawaban, { tautanAsal: permalink, hariIni });
    if (!d || !untukMahasiswa(hasil.jawaban)) {
      r.bukanLomba++;
      continue;
    }
    const kunci = kunciDuplikat(d.nama);
    if ((d.tenggat && d.tenggat < hariIni) || !kunci || ada.nama.has(kunci)) {
      r.dilewati++;
      continue;
    }
    ada.nama.add(kunci);
    calon.push({
      jenis: jenisLombaDari(d.nama, d.bidang, d.keterangan),
      nama: d.nama,
      kategori: d.kategori,
      bidang: d.bidang,
      penyelenggara: d.penyelenggara,
      keterangan: d.keterangan,
      tenggat: d.tenggat || null,
      tenggat_teks: d.tenggat_teks,
      tautan: d.tautan || permalink,
      kode: p.kode,
      akun: p.akun,
      permalink,
    });
  }

  if (calon.length) r.baru = await deps.simpan(calon);
  return r;
}

/** `Authorization: Bearer <IG_IMPOR_SECRET>`, dibandingkan timing-safe. Tanpa rahasia di server → tolak. */
export function rahasiaImporSah(header: string | null | undefined, rahasia: string | undefined): boolean {
  if (!rahasia || !header?.startsWith('Bearer ')) return false;
  const h = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(header.slice(7)), h(rahasia));
}

// ---------------------------------------------------------------------------
// Database (periode aktif)
// ---------------------------------------------------------------------------

/** Implementasi `DepsImporIg` untuk periode aktif. `null` bila tidak ada periode aktif. */
export async function depsDb(): Promise<Omit<DepsImporIg, 'rantai'> | null> {
  const { db } = await import('@/lib/db/client');
  const { withServiceContext } = await import('@/lib/db/with-audit-context');
  const [periode] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
  if (!periode) return null;
  return {
    async sudahAda(kode) {
      const baris = await db.$queryRaw<{ nama: string; kode: string | null }[]>`
        SELECT nama, validasi->>'pos_ig' AS kode FROM lomba WHERE periode_id = ${periode.id}::uuid`;
      const diminta = new Set(kode);
      return {
        kode: new Set(baris.map((b) => b.kode).filter((k): k is string => !!k && diminta.has(k))),
        nama: new Set(baris.map((b) => kunciDuplikat(b.nama)).filter(Boolean)),
      };
    },
    async simpan(calon) {
      const diambil = new Date().toISOString();
      return withServiceContext(async (tx) => {
        let n = 0;
        for (const c of calon) {
          const validasi = {
            putusan: 'LULUS',
            alasan: [{ kode: 'OTOMATIS', pesan: `Data otomatis dari Instagram @${c.akun}, dibaca AI dari caption. Cek ulang sebelum disebarkan.` }],
            url: c.permalink,
            bukti: [],
            asal: `instagram @${c.akun}`,
            diambil,
            pos_ig: c.kode,
          };
          n += await tx.$executeRaw`
            INSERT INTO lomba (periode_id, jenis, nama, kategori, bidang, penyelenggara, keterangan, tenggat, tenggat_teks, tautan, status, validasi)
            VALUES (${periode.id}::uuid, ${c.jenis}, ${c.nama}, ${c.kategori}, ${c.bidang}, ${c.penyelenggara}, ${c.keterangan},
                    ${c.tenggat}::date, ${c.tenggat_teks}, ${c.tautan}, 'KANDIDAT_AI', ${JSON.stringify(validasi)}::jsonb)
            ON CONFLICT DO NOTHING`;
        }
        return n;
      }, { timeout: 60_000 });
    },
  };
}
