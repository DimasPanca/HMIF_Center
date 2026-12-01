/**
 * Pembaca kiriman form publik (ADR-077): JSON biasa atau multipart (`data` = JSON isian, ditambah
 * berkas). Pembatas laju per hash IP dan perangkap bot `situs` dipakai bersama /api/bakat dan
 * /api/prestasi. SERVER-ONLY.
 */

import { createHash } from 'node:crypto';

import { MAKS_KIRIM_BYTE } from './kompres';

if (typeof window !== 'undefined') throw new Error('lib/berkas/form-publik.ts adalah modul server-only.');

export interface KirimanPublik {
  isian: Record<string, unknown>;
  berkas: Record<string, Buffer | null>;
  bot: boolean;
}

export async function bacaKirimanPublik(
  request: Request,
  namaBerkas: readonly string[],
): Promise<KirimanPublik | { galat: string }> {
  const jenis = request.headers.get('content-type') ?? '';
  let isian: Record<string, unknown> | null = null;
  const berkas: Record<string, Buffer | null> = Object.fromEntries(namaBerkas.map((n) => [n, null]));
  if (jenis.includes('multipart/form-data')) {
    const form = await request.formData().catch(() => null);
    if (!form) return { galat: 'Isian tidak dapat dibaca.' };
    try {
      isian = JSON.parse(String(form.get('data') ?? 'null')) as Record<string, unknown> | null;
    } catch {
      return { galat: 'Isian tidak dapat dibaca.' };
    }
    for (const n of namaBerkas) {
      const f = form.get(n);
      if (f && typeof f !== 'string' && f.size > 0) {
        if (f.size > MAKS_KIRIM_BYTE) return { galat: 'Berkas terlalu besar (maksimal 5 MB).' };
        berkas[n] = Buffer.from(await f.arrayBuffer());
      }
    }
  } else {
    isian = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  }
  if (!isian || typeof isian !== 'object') return { galat: 'Isian tidak dapat dibaca.' };
  const bot = typeof isian.situs === 'string' && isian.situs.trim() !== '';
  const { situs: _situs, ...sisa } = isian;
  void _situs;
  return { isian: sisa, berkas, bot };
}

/** Kunci pembatas laju per jaringan (hash IP, bukan IP mentah). */
export const jejakIp = (awalan: string, ip: string) =>
  createHash('sha256').update(`${awalan}:${ip}`).digest('hex').slice(0, 32);
