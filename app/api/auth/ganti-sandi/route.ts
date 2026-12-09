import { NextResponse } from 'next/server';

import { gantiSandi, sesiSaatIni, type KodeGagalGantiSandi } from '@/lib/auth/session';

/** Ganti password akun yang sedang masuk (ADR-079). Body: `{ sandi_lama, sandi_baru }`. */
const STATUS: Record<KodeGagalGantiSandi, number> = {
  INPUT_TIDAK_VALID: 422,
  SANDI_LAMA_SALAH: 403,
  TERLALU_BANYAK_PERCOBAAN: 429,
};

const teks = (v: unknown) => (typeof v === 'string' ? v : '');

export async function POST(request: Request) {
  const sesi = await sesiSaatIni();
  if (!sesi?.isActive) {
    return NextResponse.json(
      { ok: false, error: { code: 'TIDAK_TERAUTENTIKASI', message: 'Sesi tidak ditemukan atau sudah berakhir.' } },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const hasil = await gantiSandi({
    sesi,
    sandiLama: teks(body?.sandi_lama),
    sandiBaru: teks(body?.sandi_baru),
    ip: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip')?.trim() || null,
    userAgent: request.headers.get('user-agent'),
  });
  if (!hasil.ok) {
    const r = NextResponse.json({ ok: false, error: { code: hasil.kode, message: hasil.pesan } }, { status: STATUS[hasil.kode] });
    r.headers.set('Cache-Control', 'no-store');
    if (hasil.sisaDetik !== undefined) r.headers.set('Retry-After', String(hasil.sisaDetik));
    return r;
  }
  return NextResponse.json({ ok: true, data: { diganti: true } }, { headers: { 'Cache-Control': 'no-store' } });
}
