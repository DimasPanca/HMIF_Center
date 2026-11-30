/**
 * Tren konten untuk Kominfo (ADR-074). SERVER-ONLY.
 *
 * - `trenSekarang`: Google Trends harian Indonesia + topik teknologi paling ramai 48 jam terakhir
 *   (dari umpan media teknologi yang sama dengan tab berita). Tanpa AI, di-cache 30 menit.
 * - `ideDariTren`: AI (rantai Dhana: Gemini → Groq → OpenRouter) menyusun ide konten dari tren yang
 *   TIDAK sensitif. Hanya data publik (judul tren dan berita) yang dikirim; tidak ada data pribadi.
 *   Di-cache 3 jam supaya kuota AI tidak habis.
 */

import type { Konteks } from '@/lib/auth/guard';
import { adaPenyedia, tanyaAi } from '@/lib/dhana/penyedia';
import { gabungUmpan } from '@/lib/radar/rss';
import { ambilMentah } from '@/lib/radar/web';

import { anggotaDept, bacaRuang } from '../akses';
import { subjekDari, type Hasil } from '../konteks';
import { SUMBER_TEKNO } from './konten';
import { topikRamai, uraiIdeAi, uraiTrenGoogle, type IdeTren, type TopikRamai, type TrenGoogle } from './tren-murni';

if (typeof window !== 'undefined')
  throw new Error('lib/departemen/kominfo/tren.ts adalah modul server-only.');

export interface TrenSekarang {
  google: TrenGoogle[];
  teknologi: TopikRamai[];
  diperbarui: string;
  sumberGagal: string[];
  aiTersedia: boolean;
}

const CACHE_TREN_MS = 30 * 60 * 1000;
const CACHE_IDE_MS = 3 * 60 * 60 * 1000;
let cacheTren: { kapan: number; data: Omit<TrenSekarang, 'aiTersedia'> } | null = null;
let cacheIde: { kapan: number; data: IdeTren[]; penyedia: string } | null = null;

async function ambilTren(): Promise<Omit<TrenSekarang, 'aiTersedia'>> {
  if (cacheTren && Date.now() - cacheTren.kapan < CACHE_TREN_MS) return cacheTren.data;
  const [xml, umpan] = await Promise.all([
    ambilMentah('https://trends.google.com/trending/rss?geo=ID', 'application/rss+xml, application/xml, text/xml'),
    gabungUmpan(SUMBER_TEKNO, 300),
  ]);
  const batas = Date.now() - 48 * 60 * 60 * 1000;
  const baru = umpan.berita.filter((b) => !b.terbit || Date.parse(b.terbit) >= batas);
  const data = {
    google: xml ? uraiTrenGoogle(xml) : [],
    teknologi: topikRamai(baru),
    diperbarui: new Date().toISOString(),
    sumberGagal: [...(xml ? [] : ['Google Trends']), ...umpan.sumberGagal],
  };
  // Sumber gagal total tidak disimpan supaya permintaan berikutnya mencoba lagi.
  if (data.google.length > 0 || data.teknologi.length > 0) cacheTren = { kapan: Date.now(), data };
  return data;
}

export async function trenSekarang(konteks: Konteks): Promise<TrenSekarang | null> {
  if (!bacaRuang(await subjekDari(konteks), 'KOMINFO')) return null;
  return { ...(await ambilTren()), aiTersedia: adaPenyedia() };
}

const INSTRUKSI = `Kamu membantu tim Kominfo HMIF (Himpunan Mahasiswa Informatika FT Universitas Sultan Ageng Tirtayasa)
menyusun ide konten Instagram yang sedang relevan. Audiens: mahasiswa Informatika.
Aturan:
- Pakai HANYA tren dari daftar yang diberikan. Isi "tren" dengan teks tren itu PERSIS seperti di daftar.
- Hubungkan tren dengan sudut pandang teknologi, informatika, karier, keamanan digital, atau kehidupan mahasiswa.
- Jangan membuat ide tentang politik, SARA, kematian, bencana, kriminal, atau konflik.
- Format salah satu: FEED, CAROUSEL, REELS, STORY, ARTIKEL. Pilih yang paling cocok dengan isinya.
- "sudut" = satu atau dua kalimat: isi konten dan kenapa menarik bagi mahasiswa Informatika.
Jawab HANYA JSON array berisi 6 objek: [{"judul":"...","format":"CAROUSEL","sudut":"...","tren":"..."}]`;

/** Ide konten dari tren (AI). Hanya pengurus Kominfo; gagal AI dilaporkan, bukan dilempar. */
export async function ideDariTren(
  konteks: Konteks,
  segarkan = false,
): Promise<Hasil<{ ide: IdeTren[]; penyedia: string; dibuat: string }>> {
  if (!anggotaDept(await subjekDari(konteks), 'KOMINFO'))
    return { ok: false, kode: 'DILARANG', pesan: 'Hanya pengurus Kominfo yang bisa membuat ide dari tren.' };
  if (!adaPenyedia())
    return { ok: false, kode: 'BELUM_SIAP', pesan: 'Layanan AI belum dikonfigurasi di server.' };
  if (!segarkan && cacheIde && Date.now() - cacheIde.kapan < CACHE_IDE_MS)
    return {
      ok: true,
      nilai: { ide: cacheIde.data, penyedia: cacheIde.penyedia, dibuat: new Date(cacheIde.kapan).toISOString() },
    };

  const h = await susunIde(await ambilTren());
  if (!h.ok) return h;
  cacheIde = { kapan: Date.now(), data: h.nilai.ide, penyedia: h.nilai.penyedia };
  return { ok: true, nilai: { ...h.nilai, dibuat: new Date().toISOString() } };
}

/** Bagian AI dari `ideDariTren`, tanpa pemeriksaan akses dan cache (dipakai juga uji manual). */
export async function susunIde(
  tren: Pick<TrenSekarang, 'google' | 'teknologi'>,
): Promise<Hasil<{ ide: IdeTren[]; penyedia: string }>> {
  const daftar = [
    ...tren.teknologi.map((t) => ({ tren: t.topik, konteks: t.contoh.map((c) => c.judul).join(' | ') })),
    ...tren.google
      .filter((g) => !g.sensitif)
      .map((g) => ({ tren: g.judul, konteks: g.berita.map((b) => b.judul).join(' | ') })),
  ].slice(0, 16);
  if (daftar.length === 0)
    return { ok: false, kode: 'BELUM_SIAP', pesan: 'Belum ada tren yang bisa dipakai. Coba lagi nanti.' };

  const pesan = daftar.map((d, i) => `${i + 1}. ${d.tren} — berita: ${d.konteks.slice(0, 300)}`).join('\n');
  const { hasil } = await tanyaAi(INSTRUKSI, [{ peran: 'pengguna', teks: `Daftar tren hari ini:\n${pesan}` }]);
  if (!hasil)
    return { ok: false, kode: 'BELUM_SIAP', pesan: 'Layanan AI sedang tidak menjawab. Coba lagi beberapa menit lagi.' };
  const ide = uraiIdeAi(
    hasil.jawaban,
    daftar.map((d) => d.tren),
  );
  if (ide.length === 0)
    return { ok: false, kode: 'BELUM_SIAP', pesan: 'Jawaban AI tidak bisa dipakai. Tekan buat ulang.' };
  return { ok: true, nilai: { ide, penyedia: hasil.penyedia } };
}

/** Tren mentah tanpa pemeriksaan akses (uji manual). */
export const trenMentah = () => ambilTren();
