/**
 * Info lomba hybrid (ADR-082). SERVER-ONLY. Satu poster atau satu tautan → draf form "Tambah lomba".
 *
 * Tautan dibuka dengan `periksaUrl` di SETIAP lompatan (host internal ditolak), robot memperkenalkan
 * diri, tanpa login. Tidak ada yang disimpan di sini: pengurus memeriksa draf lalu menyimpan lewat
 * `POST /api/lomba` biasa.
 */

import { tanyaAi, type Penyedia } from '@/lib/dhana/penyedia';

import { instruksiEkstrak, JENIS_POSTER, metaHalaman, POSTER_MAKS_BYTE, rapikanDraf, type DrafLomba } from './urai-ekstrak';
import { periksaUrl } from './validator';
import { UA_RADAR } from './web';

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface MasukanEkstrak {
  jenis: 'AKADEMIK' | 'NON_AKADEMIK';
  hariIni: string;
  tautan?: string;
  poster?: { mime: string; data: Buffer };
}

export type HasilEkstrak =
  | { ok: true; nilai: { draf: DrafLomba; sumber: 'poster' | 'tautan'; penyedia: string } }
  | { ok: false; kode: 'VALIDASI_GAGAL' | 'SUMBER_GAGAL' | 'AI_GAGAL'; pesan: string };

const BATAS_HTML = 1_500_000;

type HasilAmbil = { ok: true; url: string; jenis: string; isi: Buffer } | { ok: false; status: number };

/** Mengambil satu URL publik; pengalihan maks. 3 kali, tiap tujuan diperiksa ulang. */
export async function ambilAman(url: string, accept: string, maksByte: number, ambil: FetchLike = fetch): Promise<HasilAmbil> {
  let tujuan = url;
  try {
    for (let lompat = 0; lompat <= 3; lompat++) {
      const cek = periksaUrl(tujuan);
      if ('alasan' in cek) return { ok: false, status: 0 };
      const r = await ambil(cek.url, {
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000),
        headers: { Accept: accept, 'User-Agent': UA_RADAR, 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.6' },
      });
      if (r.status >= 300 && r.status < 400) {
        const lokasi = r.headers.get('location');
        if (!lokasi) return { ok: false, status: r.status };
        tujuan = new URL(lokasi, cek.url).toString();
        continue;
      }
      if (!r.ok) return { ok: false, status: r.status };
      const panjang = Number(r.headers.get('content-length') ?? 0);
      if (panjang > maksByte) return { ok: false, status: 413 };
      const isi = Buffer.from(await r.arrayBuffer());
      if (isi.length > maksByte) return { ok: false, status: 413 };
      return { ok: true, url: cek.url, jenis: (r.headers.get('content-type') ?? '').toLowerCase(), isi };
    }
    return { ok: false, status: 0 };
  } catch {
    return { ok: false, status: 0 };
  }
}

const PESAN_IG = 'Halaman itu tidak bisa dibaca tanpa login (biasanya Instagram). Unggah tangkapan layar posternya saja.';

export async function ekstrakLomba(
  m: MasukanEkstrak,
  { ambil = fetch, rantai }: { ambil?: FetchLike; rantai?: readonly Penyedia[] } = {},
): Promise<HasilEkstrak> {
  let gambar: { mime: string; data: string } | undefined;
  let teks = '';
  let tautanAsal = '';

  if (m.poster) {
    if (!(JENIS_POSTER as readonly string[]).includes(m.poster.mime) || m.poster.data.length > POSTER_MAKS_BYTE)
      return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Poster harus JPG, PNG, atau WebP, maksimal 4 MB.' };
    gambar = { mime: m.poster.mime, data: m.poster.data.toString('base64') };
    teks = 'Baca poster lomba terlampir.';
  } else if (m.tautan?.trim()) {
    const cek = periksaUrl(m.tautan);
    if ('alasan' in cek) return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Tautan harus alamat halaman web publik (https://…).' };
    tautanAsal = cek.url;
    const h = await ambilAman(cek.url, 'text/html,application/xhtml+xml', BATAS_HTML, ambil);
    if (!h.ok || !/html/.test(h.jenis))
      return {
        ok: false,
        kode: 'SUMBER_GAGAL',
        pesan: [401, 403, 429].includes(h.ok ? 0 : h.status) ? PESAN_IG : 'Halaman tidak dapat dibuka. Periksa tautannya, atau unggah posternya.',
      };
    const meta = metaHalaman(h.isi.toString('utf8'), h.url);
    if (meta.gambar) {
      const g = await ambilAman(meta.gambar, 'image/*', POSTER_MAKS_BYTE, ambil);
      const mime = g.ok ? g.jenis.split(';')[0]!.trim() : '';
      if (g.ok && (JENIS_POSTER as readonly string[]).includes(mime)) gambar = { mime, data: g.isi.toString('base64') };
    }
    const isiHalaman = [meta.judul, meta.deskripsi].filter(Boolean).join('\n');
    if (!gambar && !meta.deskripsi) return { ok: false, kode: 'SUMBER_GAGAL', pesan: PESAN_IG };
    teks = [`Tautan: ${cek.url}`, isiHalaman && `Caption/ringkasan halaman:\n${isiHalaman}`, !/instagram\.com$/i.test(new URL(cek.url).hostname) && meta.teks && `Teks halaman:\n${meta.teks}`]
      .filter(Boolean)
      .join('\n\n');
  } else {
    return { ok: false, kode: 'VALIDASI_GAGAL', pesan: 'Unggah poster atau tempel tautannya.' };
  }

  const sistem = instruksiEkstrak(m.hariIni, m.jenis);
  const pesan = [{ peran: 'pengguna' as const, teks }];
  const opsiRantai = rantai ? { rantai } : {};
  let { hasil } = await tanyaAi(sistem, pesan, { json: true, ...(gambar ? { gambar } : {}), ...opsiRantai });
  // Penyedia visi habis/gagal, tetapi caption ada: coba sekali dengan teks saja.
  if (!hasil && gambar && !m.poster) ({ hasil } = await tanyaAi(sistem, pesan, { json: true, ...opsiRantai }));
  if (!hasil) return { ok: false, kode: 'AI_GAGAL', pesan: 'AI sedang tidak tersedia. Coba lagi beberapa menit lagi, atau isi manual.' };

  const draf = rapikanDraf(hasil.jawaban, { tautanAsal, hariIni: m.hariIni });
  if (!draf) return { ok: false, kode: 'AI_GAGAL', pesan: 'AI tidak menemukan info lomba di situ. Coba poster yang lebih jelas, atau isi manual.' };
  return { ok: true, nilai: { draf, sumber: m.poster ? 'poster' : 'tautan', penyedia: hasil.penyedia } };
}
