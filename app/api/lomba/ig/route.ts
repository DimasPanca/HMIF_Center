import { after } from 'next/server';

import { gagal, sukses } from '@/lib/http/respond';
import { ambilKunci, lepasKunciSaja } from '@/lib/ig/antrean';
import { jalankanImporIg } from '@/lib/ig/jalan';
import { igSiap, konfigIg } from '@/lib/ig/konfig';
import { statusPanel } from '@/lib/ig/panel';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';

import { aksesIg } from '@/app/api/lomba/ig/_akses';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Jalan tombol berlangsung di `after()`, dibatasi IG_MAKS_DETIK_TOMBOL (bawaan 240 dtk).
export const maxDuration = 300;

/** Status panel "Sumber Instagram" (ADR-085, spec §9). */
export async function GET() {
  const a = await aksesIg();
  if (!a.ok) return a.respons;
  return sukses(await statusPanel());
}

/** Tombol "Ambil sekarang": memulai atau melanjutkan antrean; tidak pernah dua jalan bersamaan. */
export async function POST(req: Request) {
  const a = await aksesIg();
  if (!a.ok) return a.respons;
  const body = (await req.json().catch(() => null)) as { aksi?: unknown } | null;
  if (body?.aksi !== 'ambil') return gagal('VALIDASI_GAGAL', 'Aksi tidak dikenal.', { status: 422 });
  if (!igSiap(konfigIg())) return gagal('BELUM_SIAP', 'Token Instagram belum diatur di server.', { status: 503 });
  // Kunci diambil di sini (bukan di after()) agar klik saat jalan lain berlangsung tidak memakan kuota 3/jam (review M-4).
  if (!(await ambilKunci())) return sukses({ dilewati: 'SEDANG_BERJALAN' });
  const batas = await cekBatas('ig-ambil', 3, 60 * 60);
  if (!batas.ok) {
    await lepasKunciSaja();
    return respons429(batas, 'Impor Instagram baru saja dijalankan. Coba lagi nanti.');
  }
  console.warn(`[ig] tombol oleh ${a.konteks.sesi.userId}`);
  after(() => jalankanImporIg({ pemicu: 'tombol', kunciDipegang: true }).then(() => undefined));
  return sukses({ dimulai: true }, { status: 202 });
}
