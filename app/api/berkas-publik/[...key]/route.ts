import { storage } from '@/lib/storage';
import { bucketUntuk } from '@/lib/storage/keys';

export const runtime = 'nodejs';

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  gif: 'image/gif',
};

/**
 * Berkas bucket "publik" (avatar, aset stempel) tanpa sesi (ADR-078). Penyedia S3 menyimpan keduanya
 * privat; rute ini yang menyajikan, dan HANYA untuk key yang menurut keys.ts memang publik. Key privat
 * dijawab 404 seolah tidak ada, supaya rute ini tidak bisa dipakai menebak berkas privat.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key: bagian } = await params;
  const key = bagian.map((b) => decodeURIComponent(b)).join('/');
  if (!key || key.includes('..') || bucketUntuk(key) !== 'public') return new Response('Tidak ditemukan', { status: 404 });
  try {
    const isi = await storage.get(key);
    const ext = key.split('.').pop()?.toLowerCase() ?? '';
    return new Response(new Uint8Array(isi), {
      headers: {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Tidak ditemukan', { status: 404 });
  }
}
