/**
 * Ekstraksi info lomba dari satu postingan Instagram (ADR-085, spec §5.5). SERVER-ONLY.
 *
 * Caption dulu (murah). AI visi membaca poster hanya bila data penting (nama, tenggat, tautan daftar,
 * penyelenggara) kosong atau keyakinan AI di bawah ambang, dan anggaran AI masih ada. Gambar diunduh
 * saat itu juga dari URL CDN (kedaluwarsa), dibaca, lalu dibuang — tidak disimpan.
 */
import { tanyaAi, type Penyedia } from '@/lib/dhana/penyedia';
import { ambilAman } from '@/lib/radar/ekstrak-lomba';
import { KATA_LOMBA } from '@/lib/radar/impor-ig';
import {
  instruksiEkstrak,
  JENIS_POSTER,
  POSTER_MAKS_BYTE,
  rapikanDraf,
  teksPolos,
  untukMahasiswa,
  type DrafLomba,
} from '@/lib/radar/urai-ekstrak';
import { captionDikecualikan, jenisLombaDari, lombaDikecualikan } from '@/lib/radar/urai-lomba';

if (typeof window !== 'undefined') throw new Error('lib/ig/ekstrak.ts adalah modul server-only.');

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface PosEkstrak {
  akun: string;
  waktu: string;
  permalink: string;
  caption: string;
  gambar: string[];
}

export type HasilEkstrakPos =
  | {
      hasil: 'LOMBA';
      draf: DrafLomba;
      jenis: 'AKADEMIK' | 'NON_AKADEMIK';
      panggilanAi: number;
      pakaiVisi: boolean;
    }
  /** GAGAL_POSTER: info hanya di poster dan poster tak bisa dibuka. TUNDA: poster perlu dibaca tetapi anggaran AI jalan ini habis. */
  | {
      hasil: 'BUKAN_LOMBA' | 'GAGAL_AI' | 'GAGAL_POSTER' | 'TUNDA';
      panggilanAi: number;
      pakaiVisi: boolean;
    };

const MAKS_SLIDE_VISI = 2;
const KOLOM_PENTING = ['nama', 'tenggat', 'penyelenggara'] as const;
const KOLOM_BENTROK = ['nama', 'tenggat', 'tautan'] as const;
const dariInstagram = (url: string) => /^https:\/\/(www\.)?instagram\.com\//.test(url);

/** Poster perlu dibaca: draf belum ada, data penting kosong, tautan daftar belum ada, atau AI kurang yakin. */
export function perluVisi(d: DrafLomba | null, ambang: number): boolean {
  if (!d) return true;
  if (KOLOM_PENTING.some((k) => !d[k])) return true;
  if (!d.tautan || dariInstagram(d.tautan)) return true;
  return d.keyakinan < ambang;
}

/** Gabung hasil caption + poster: isian caption dipertahankan, kosong diisi poster, bentrok dicatat. */
export function gabungDraf(caption: DrafLomba | null, poster: DrafLomba | null): DrafLomba | null {
  if (!caption || !poster) return caption ?? poster;
  const g: DrafLomba = { ...caption };
  for (const [k, v] of Object.entries(poster) as [keyof DrafLomba, DrafLomba[keyof DrafLomba]][]) {
    if (k === 'keyakinan' || k === 'catatan') continue;
    const sekarang = g[k];
    const kosong =
      sekarang === '' ||
      (k === 'tautan' && typeof sekarang === 'string' && dariInstagram(sekarang));
    if (kosong && v) (g as unknown as Record<string, unknown>)[k] = v;
  }
  const bentrok = KOLOM_BENTROK.filter(
    (k) =>
      caption[k] &&
      poster[k] &&
      caption[k] !== poster[k] &&
      !(k === 'tautan' && (dariInstagram(caption[k]) || dariInstagram(poster[k]))),
  );
  g.keyakinan = Math.max(caption.keyakinan, poster.keyakinan);
  if (bentrok.length) {
    g.keyakinan = Math.max(0, Math.min(caption.keyakinan, poster.keyakinan) - 0.2);
    g.catatan = [g.catatan, `Caption dan poster berbeda: ${bentrok.join(', ')}.`]
      .filter(Boolean)
      .join(' ');
  }
  return g;
}

export async function ekstrakPos(
  p: PosEkstrak,
  hariIni: string,
  o: { sisaAi: number; ambang: number; rantai?: readonly Penyedia[]; ambil?: FetchLike },
): Promise<HasilEkstrakPos> {
  // Huruf gaya Unicode (𝗟𝗢𝗠𝗕𝗔) dinormalkan dulu (review I-3).
  if (!KATA_LOMBA.test(teksPolos(p.caption)))
    return { hasil: 'BUKAN_LOMBA', panggilanAi: 0, pakaiVisi: false };
  // Lomba puisi/pidato/hukum yang jelas dari judul caption: dibuang tanpa AI.
  if (captionDikecualikan(teksPolos(p.caption))) return { hasil: 'BUKAN_LOMBA', panggilanAi: 0, pakaiVisi: false };
  if (o.sisaAi < 1) return { hasil: 'GAGAL_AI', panggilanAi: 0, pakaiVisi: false };
  const sistem = instruksiEkstrak(hariIni, jenisLombaDari(p.caption));
  const opsiRantai = o.rantai ? { rantai: o.rantai } : {};
  const pembuka = `Postingan Instagram @${p.akun} (${p.waktu.slice(0, 10)}).`;
  let ai = 0;
  let pakaiVisi = false;
  let adaJawaban = false;
  let posterTerbaca = 0;

  const cap = await tanyaAi(
    sistem,
    [{ peran: 'pengguna', teks: `${pembuka} Caption:\n\n${p.caption}` }],
    { json: true, ...opsiRantai },
  );
  ai++;
  if (cap.hasil) {
    adaJawaban = true;
    if (!untukMahasiswa(cap.hasil.jawaban))
      return { hasil: 'BUKAN_LOMBA', panggilanAi: ai, pakaiVisi };
  }
  let draf = cap.hasil
    ? rapikanDraf(cap.hasil.jawaban, { tautanAsal: p.permalink, hariIni })
    : null;
  // Pidato, hukum, puisi: tidak dimasukkan; poster tidak perlu dibaca (hemat kuota AI).
  if (draf && lombaDikecualikan(draf.nama, draf.bidang))
    return { hasil: 'BUKAN_LOMBA', panggilanAi: ai, pakaiVisi };

  for (const url of p.gambar.slice(0, MAKS_SLIDE_VISI)) {
    if (!perluVisi(draf, o.ambang) || ai >= o.sisaAi) break;
    pakaiVisi = true;
    const g = await ambilAman(url, 'image/*', POSTER_MAKS_BYTE, o.ambil);
    const mime = g.ok ? g.jenis.split(';')[0]!.trim() : '';
    if (!g.ok || !(JENIS_POSTER as readonly string[]).includes(mime)) break; // URL CDN kedaluwarsa: slide lain juga
    posterTerbaca++;
    const vis = await tanyaAi(
      sistem,
      [
        {
          peran: 'pengguna',
          teks: `${pembuka} Baca poster lomba terlampir. Caption:\n\n${p.caption.slice(0, 2000)}`,
        },
      ],
      { json: true, gambar: { mime, data: g.isi.toString('base64') }, ...opsiRantai },
    );
    ai++;
    if (!vis.hasil) continue;
    adaJawaban = true;
    if (!untukMahasiswa(vis.hasil.jawaban))
      return { hasil: 'BUKAN_LOMBA', panggilanAi: ai, pakaiVisi };
    draf = gabungDraf(draf, rapikanDraf(vis.hasil.jawaban, { tautanAsal: p.permalink, hariIni }));
  }

  // Info hanya di poster tetapi poster tak bisa dibuka: jangan dibuang diam-diam sebagai bukan lomba (review I-2).
  if (!draf && adaJawaban && p.gambar.length > 0 && posterTerbaca === 0 && pakaiVisi)
    return { hasil: 'GAGAL_POSTER', panggilanAi: ai, pakaiVisi };
  if (!draf && adaJawaban && p.gambar.length > 0 && !pakaiVisi && ai >= o.sisaAi)
    return { hasil: 'TUNDA', panggilanAi: ai, pakaiVisi };
  if (!draf) return { hasil: adaJawaban ? 'BUKAN_LOMBA' : 'GAGAL_AI', panggilanAi: ai, pakaiVisi };
  if (lombaDikecualikan(draf.nama, draf.bidang))
    return { hasil: 'BUKAN_LOMBA', panggilanAi: ai, pakaiVisi };
  return {
    hasil: 'LOMBA',
    draf,
    jenis: jenisLombaDari(draf.nama, draf.bidang, draf.keterangan),
    panggilanAi: ai,
    pakaiVisi,
  };
}
