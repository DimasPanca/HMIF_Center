/**
 * Dhana (ADR-060, ADR-062, ADR-063, ADR-080): POST {pesan:[{peran,teks}]} →
 *   { jenis:'jawaban', jawaban, sumber, penyedia? }      jawaban biasa (kompatibel panel lama)
 *   { jenis:'pertanyaan', pengantar, butir, sumber }     kartu klarifikasi sebelum membuat sesuatu
 *   { jenis:'draf', draf, sumber }                        draf aksi yang menunggu konfirmasi pengguna
 *
 * Hanya pengguna yang masuk; batas pertanyaan per jam per pengguna. Model membalas amplop JSON
 * (`lib/dhana/agent/amplop.ts`). Route TIDAK pernah menjalankan aksi: draf dieksekusi peramban lewat
 * route fitur biasa setelah pengguna menekan konfirmasi, sehingga guard/RLS/audit fitur tetap
 * berlaku. Aksi di luar registri atau di luar hak pengguna ditolak di sini. Percakapan tidak disimpan.
 */

import { konteksSaatIni } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import { aksiUntuk, type JenisRujukan } from '@/lib/dhana/agent/aksi';
import { uraiAmplop } from '@/lib/dhana/agent/amplop';
import { muatRujukan } from '@/lib/dhana/agent/rujukan';
import { susunDraf } from '@/lib/dhana/agent/susun';
import { muatAlur, muatPengetahuan } from '@/lib/dhana/pengetahuan';
import { adaPenyedia, type PesanAi, tanyaAi } from '@/lib/dhana/penyedia';
import { instruksiAgent, pilihKonteks, SkemaChatDhana, tanpaEmDash } from '@/lib/dhana/prompt';
import type { BagianGuide } from '@/lib/guide/cari';
import { muatIndeks } from '@/lib/guide/sumber';
import { gagal, sukses } from '@/lib/http/respond';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';

const BATAS = { batas: 30, jendelaDetik: 60 * 60 };
const TANPA_CACHE = { 'Cache-Control': 'no-store' };

const GAGAL_SUSUN = 'Maaf, aku belum berhasil menyusun drafnya. Coba jelaskan lagi atau buat lewat menu.';
const TERLARANG =
  'Itu termasuk fitur sensitif atau di luar hakmu, jadi aku tidak bisa membuatkannya. Ini langkahnya kalau mau mengerjakan sendiri:';

/** Teks buku alur pertama di konteks, judul markdown diubah jadi tebal (panel tidak merender judul). */
function teksAlur(pilihan: BagianGuide[]): string {
  const a = pilihan.find((b) => b.dokId.startsWith('alur-'));
  return a ? `\n\n**${a.judul}**\n${a.teks.replace(/^#+\s+(.+)$/gm, '**$1**')}` : '';
}

type Olahan = { ok: true; data: Record<string, unknown> } | { ok: false; galat: string };

export async function POST(request: Request) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive) return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });
  if (!adaPenyedia()) return gagal('LAYANAN_TIDAK_TERSEDIA', 'Dhana belum dikonfigurasi. Hubungi Admin.', { status: 503 });

  let masukan: unknown;
  try {
    masukan = await request.json();
  } catch {
    return gagal('VALIDASI_GAGAL', 'Pesan tidak dapat dibaca.', { status: 422 });
  }
  const parse = SkemaChatDhana.safeParse(masukan);
  if (!parse.success) return gagal('VALIDASI_GAGAL', parse.error.issues[0]?.message ?? 'Pesan tidak valid.', { status: 422 });

  const batas = await cekBatas(`dhana:${konteks.sesi.userId}`, BATAS.batas, BATAS.jendelaDetik);
  if (!batas.ok) return respons429(batas, 'Kamu sudah bertanya cukup banyak dalam satu jam. Coba lagi sebentar lagi, ya.');

  // Rujukan hanya untuk jenis yang dipakai aksi milik pengguna ini.
  // Kode departemen pengguna: syarat aksi berbasis keanggotaan (mis. lomba INT/RND/MIKAT).
  const kodeDept = konteks.departemenIds.length
    ? (await db.departemen.findMany({ where: { id: { in: konteks.departemenIds } }, select: { kode: true } })).map((d) => d.kode)
    : [];
  const aksi = aksiUntuk(konteks.roles, kodeDept);
  const jenisRujukan = [...new Set(aksi.flatMap((a) => a.rujukan.map((r) => r.jenis)))] as JenisRujukan[];
  const [indeks, aturan, alur, opsiRujukan] = await Promise.all([muatIndeks(), muatPengetahuan(), muatAlur(), muatRujukan(konteks, jenisRujukan)]);
  const pilihan = pilihKonteks(indeks, parse.data.pesan, aturan, alur);
  // Rujukan: bagian Guide (bisa dibuka) dan pasal aturan organisasi yang dipakai sebagai konteks.
  const sumber = pilihan
    .slice(0, 4)
    .map((b) => ({ dokId: b.dokId, id: b.id, judul: tanpaEmDash(b.judul), dokJudul: tanpaEmDash(b.dokJudul) }));

  // Model hanya melihat NAMA rujukan, tidak pernah id.
  const namaRujukan = Object.fromEntries(Object.entries(opsiRujukan).map(([k, v]) => [k, v.map((x) => ({ nama: x.nama }))]));
  const sistem = instruksiAgent(pilihan, konteks.sesi.namaLengkap, aksi, namaRujukan);

  const balasJawaban = (teks: string, penyedia?: string) =>
    sukses({ jenis: 'jawaban', jawaban: tanpaEmDash(teks), sumber, ...(penyedia ? { penyedia } : {}) }, { headers: TANPA_CACHE });

  /** Urai balasan model menjadi data respons; `terlarang` langsung dijawab tanpa minta ulang. */
  const olah = (teks: string, penyedia: string): Olahan => {
    const u = uraiAmplop(teks);
    if (!u.ok) return u;
    const a = u.amplop;
    if (a.jenis === 'jawaban') return { ok: true, data: { jenis: 'jawaban', jawaban: tanpaEmDash(a.teks), sumber, penyedia } };
    if (a.jenis === 'pertanyaan')
      return { ok: true, data: { jenis: 'pertanyaan', pengantar: tanpaEmDash(a.pengantar), butir: a.butir, sumber, penyedia } };
    const d = susunDraf(a, konteks.roles, opsiRujukan, kodeDept);
    if (d.ok) return { ok: true, data: { jenis: 'draf', draf: d.draf, sumber, penyedia } };
    if (d.terlarang) return { ok: true, data: { jenis: 'jawaban', jawaban: tanpaEmDash(TERLARANG + teksAlur(pilihan)), sumber, penyedia } };
    return { ok: false, galat: d.galat };
  };

  const pertama = await tanyaAi(sistem, parse.data.pesan, { json: true });
  for (const g of pertama.gagal) console.warn(`[dhana] ${g.penyedia} ${g.status}: ${g.pesan}`);

  if (!pertama.hasil) {
    // Semua penyedia gagal (mis. kuota habis di semuanya): tetap bantu dengan rujukan paling relevan.
    if (sumber.length)
      return sukses(
        {
          jenis: 'jawaban',
          jawaban: 'Layanan AI Dhana sedang tidak tersedia, jadi aku belum bisa menyusun jawaban. Bagian berikut kemungkinan menjawab pertanyaanmu:',
          sumber,
          cadangan: true,
        },
        { headers: TANPA_CACHE },
      );
    return gagal('LAYANAN_TIDAK_TERSEDIA', 'Layanan AI Dhana sedang tidak tersedia. Coba lagi beberapa saat lagi, atau cari di Guide.', {
      status: 503,
      headers: TANPA_CACHE,
    });
  }

  const h1 = olah(pertama.hasil.jawaban, pertama.hasil.penyedia);
  if (h1.ok) return sukses(h1.data, { headers: TANPA_CACHE });

  // Minta ulang SEKALI dengan galatnya; masih gagal → jawaban cadangan + alur terkait.
  console.warn(`[dhana] amplop tidak sah (${pertama.hasil.penyedia}): ${h1.galat.slice(0, 200)}`);
  const ulang: PesanAi[] = [
    ...parse.data.pesan,
    { peran: 'dhana', teks: pertama.hasil.jawaban.slice(0, 6000) },
    { peran: 'pengguna', teks: `Balasanmu tidak sah: ${h1.galat.slice(0, 300)}. Balas ulang JSON yang sah.` },
  ];
  const kedua = await tanyaAi(sistem, ulang, { json: true });
  if (kedua.hasil) {
    const h2 = olah(kedua.hasil.jawaban, kedua.hasil.penyedia);
    if (h2.ok) return sukses(h2.data, { headers: TANPA_CACHE });
    console.warn(`[dhana] amplop ulang tidak sah (${kedua.hasil.penyedia}): ${h2.galat.slice(0, 200)}`);
  }
  return balasJawaban(GAGAL_SUSUN + teksAlur(pilihan));
}
