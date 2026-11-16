/**
 * Isu nasional untuk bahan kajian Kaderisasi (ADR-068). SERVER-ONLY.
 *
 * Sumber: umpan RSS resmi media nasional (daftar tetap di bawah, bukan URL dari pengguna, sehingga
 * tidak membuka celah SSRF). Hasil di-cache 30 menit per sumber. Pengurus menyimpan berita yang
 * layak dikaji ke `bahan_isu`. Tidak ada data pribadi yang keluar dari aplikasi.
 */

import { z } from 'zod';

import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { TxKlien } from '@/lib/db/with-audit-context';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kaderisasi/isu.ts adalah modul server-only.');

export const SUMBER_ISU = [
  { kode: 'antara', nama: 'Antara', url: 'https://www.antaranews.com/rss/terkini.xml' },
  {
    kode: 'antara-politik',
    nama: 'Antara Politik',
    url: 'https://www.antaranews.com/rss/politik.xml',
  },
  { kode: 'cnn', nama: 'CNN Indonesia', url: 'https://www.cnnindonesia.com/nasional/rss' },
  { kode: 'tempo', nama: 'Tempo', url: 'https://rss.tempo.co/nasional' },
  { kode: 'detik', nama: 'detikNews', url: 'https://news.detik.com/berita/rss' },
  { kode: 'republika', nama: 'Republika', url: 'https://www.republika.co.id/rss' },
] as const;

export interface BeritaIsu {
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
export function uraiRss(xml: string, sumber: string): BeritaIsu[] {
  const hasil: BeritaIsu[] = [];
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
const cache = new Map<string, { kapan: number; data: BeritaIsu[] }>();

async function ambilSumber(s: (typeof SUMBER_ISU)[number]): Promise<BeritaIsu[]> {
  const c = cache.get(s.kode);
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
    cache.set(s.kode, { kapan: Date.now(), data });
    return data;
  } catch {
    return c?.data ?? [];
  }
}

export interface UmpanIsu {
  berita: BeritaIsu[];
  sumberGagal: string[];
}

/** Gabungan semua sumber, terbaru dulu, judul kembar (beda media) dirapatkan. */
export async function umpanIsu(konteks: Konteks): Promise<UmpanIsu | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  const per = await Promise.all(SUMBER_ISU.map(ambilSumber));
  const sumberGagal = SUMBER_ISU.filter((_, i) => per[i]!.length === 0).map((s) => s.nama);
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
    .slice(0, 300);
  return { berita, sumberGagal };
}

// ---------------------------------------------------------------------------
// Bahan isu tersimpan
// ---------------------------------------------------------------------------

export const SkemaBahanIsu = z.object({
  judul: z.string().trim().min(3, 'Judul berita kosong.').max(500),
  tautan: z
    .string()
    .trim()
    .max(1000)
    .regex(/^https?:\/\//i, 'Tautan berita harus diawali http:// atau https://.'),
  sumber: z.string().trim().max(100).default(''),
  terbit: z.iso.datetime().nullable().optional().default(null),
  catatan: z.string().trim().max(2000).default(''),
});

export interface BahanIsu {
  id: string;
  judul: string;
  tautan: string;
  sumber: string;
  terbit: string | null;
  catatan: string;
  penyimpan: string | null;
  created_at: string;
}

export async function daftarBahanIsu(konteks: Konteks): Promise<BahanIsu[] | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KAD')) return null;
  const baris = await db.$queryRaw<
    (Omit<BahanIsu, 'terbit' | 'created_at'> & { terbit: Date | null; created_at: Date })[]
  >`
    SELECT b.id::text, b.judul, b.tautan, b.sumber, b.terbit, b.catatan, u.nama_lengkap AS penyimpan, b.created_at
    FROM bahan_isu b LEFT JOIN app_user u ON u.id = b.dibuat_oleh
    WHERE b.periode_id = ${konteks.periodeId}::uuid
    ORDER BY b.created_at DESC
    LIMIT 300`;
  return baris.map((b) => ({
    ...b,
    terbit: b.terbit?.toISOString() ?? null,
    created_at: b.created_at.toISOString(),
  }));
}

export async function simpanBahanIsu(
  tx: TxKlien,
  konteks: Konteks,
  masukan: unknown,
): Promise<Hasil<{ id: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD'))
    return {
      ok: false,
      kode: 'DILARANG',
      pesan: 'Hanya pengurus Departemen Kaderisasi yang menyimpan bahan isu.',
    };
  const p = SkemaBahanIsu.safeParse(masukan);
  if (!p.success)
    return {
      ok: false,
      kode: 'VALIDASI_GAGAL',
      pesan: p.error.issues[0]?.message ?? 'Isian tidak valid.',
    };
  const [b] = await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO bahan_isu (periode_id, judul, tautan, sumber, terbit, catatan, dibuat_oleh)
    VALUES (${konteks.periodeId}::uuid, ${p.data.judul}, ${p.data.tautan}, ${p.data.sumber},
            ${p.data.terbit}::timestamptz, ${p.data.catatan}, ${konteks.sesi.userId}::uuid)
    ON CONFLICT (periode_id, tautan) DO NOTHING
    RETURNING id::text`;
  if (!b)
    return { ok: false, kode: 'DUPLIKAT', pesan: 'Berita ini sudah disimpan sebagai bahan isu.' };
  return { ok: true, nilai: { id: b.id } };
}

export async function hapusBahanIsu(
  tx: TxKlien,
  konteks: Konteks,
  id: string,
): Promise<Hasil<null>> {
  if (!anggotaDept(await subjekDari(konteks), 'KAD') || !z.uuid().safeParse(id).success)
    return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Bahan isu tidak ditemukan.' };
  const n = await tx.$executeRaw`
    DELETE FROM bahan_isu WHERE id = ${id}::uuid AND periode_id = ${konteks.periodeId}::uuid`;
  return n
    ? { ok: true, nilai: null }
    : { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Bahan isu tidak ditemukan.' };
}
