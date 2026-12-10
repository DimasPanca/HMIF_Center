/**
 * POST /api/rapat/[kode]/aksi — `{ aksi, kursor? }` (ADR-084). Chat 30/menit, reaksi 20/menit per peserta.
 * Setelah `akhiri` di rapat yang pernah dicatat, ringkasan AI dibuat di latar (`after()`), di luar respons.
 */
import { after } from 'next/server';

import { gagal } from '@/lib/http/respond';
import { jawab, kodeSah, kodeTakDikenal, kunciPemanggil, pemanggilRapat, tanpaPemanggil, transaksi } from '@/lib/rapat/pemanggil';
import { jalankanRingkas } from '@/lib/rapat/jalankan-ringkas';
import { aksi } from '@/lib/rapat/service';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const BATAS = { chat: [30, 'Terlalu banyak pesan. Tunggu sebentar.'], reaksi: [20, 'Terlalu banyak reaksi. Tunggu sebentar.'] } as const;

export async function POST(req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!kodeSah(kode)) return kodeTakDikenal();
  const p = await pemanggilRapat(kode);
  if (!p) return tanpaPemanggil();
  const badan = (await req.json().catch(() => null)) as { aksi?: { jenis?: unknown }; kursor?: unknown } | null;
  if (!badan?.aksi) return gagal('VALIDASI_GAGAL', 'Aksi tidak sah.', { status: 422 });
  const jenis = badan.aksi.jenis;
  if (jenis === 'chat' || jenis === 'reaksi') {
    const [maks, pesan] = BATAS[jenis];
    const b = await cekBatas(`rapat-${jenis}:${kunciPemanggil(p)}`, maks, 60);
    if (!b.ok) return respons429(b, pesan);
  }
  const kursor = typeof badan.kursor === 'string' ? badan.kursor.slice(0, 40) : null;
  const h = await transaksi(req, p, (tx) => aksi(tx, p, kode, badan.aksi, kursor));
  if (h.ok && jenis === 'akhiri' && h.nilai.rapat.status === 'SELESAI') {
    after(async () => {
      const r = await jalankanRingkas(kode);
      if (!r.ok && !r.dilewati) console.warn(`[rapat] ringkasan otomatis ${kode} gagal: ${r.pesan}`);
    });
  }
  return jawab(h);
}
