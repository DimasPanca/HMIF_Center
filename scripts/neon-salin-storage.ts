/**
 * neon-salin-storage — salin seluruh berkas Supabase Storage ke Neon Object Storage (ADR-078).
 *
 *   npx tsx scripts/neon-salin-storage.ts
 *
 * Sumber dari `.env.local.supabase` (cadangan env Supabase, HANYA DIBACA), tujuan dari `.env.neon`. Key tetap sama, jadi baris
 * database yang menyimpan key tidak perlu diubah. Berkas yang sudah ada di tujuan dengan ukuran sama
 * dilewati, sehingga aman dijalankan ulang sesaat sebelum pindah.
 */

import fs from 'node:fs';
import path from 'node:path';

import { S3Client } from '@aws-sdk/client-s3';
import { createClient } from '@supabase/supabase-js';

import { S3Adapter } from '../lib/storage/s3-adapter';
import { SupabaseStorageAdapter } from '../lib/storage/supabase-adapter';

function bacaEnv(berkas: string): Record<string, string> {
  const o: Record<string, string> = {};
  for (const b of fs.readFileSync(path.join(process.cwd(), berkas), 'utf8').split(/\r?\n/)) {
    const t = b.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    o[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return o;
}

const MIME: Record<string, string> = {
  json: 'application/json',
  gz: 'application/gzip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  zip: 'application/zip',
};

async function utama(): Promise<void> {
  const a = bacaEnv('.env.local.supabase');
  const b = bacaEnv('.env.neon');
  if (!a.NEXT_PUBLIC_SUPABASE_URL || !a.SUPABASE_SECRET_KEY) throw new Error('.env.local.supabase tidak memuat kredensial Supabase.');
  if (!/neon\.tech/.test(b.AWS_ENDPOINT_URL_S3 ?? '')) throw new Error('.env.neon tidak memuat endpoint Neon Object Storage.');

  const sumber = new SupabaseStorageAdapter(
    createClient(a.NEXT_PUBLIC_SUPABASE_URL, a.SUPABASE_SECRET_KEY, { auth: { persistSession: false } }),
  );
  // Adapter Supabase membaca URL dasar dari env untuk berkas publik.
  process.env.NEXT_PUBLIC_SUPABASE_URL = a.NEXT_PUBLIC_SUPABASE_URL;
  process.env.SUPABASE_SECRET_KEY = a.SUPABASE_SECRET_KEY;
  const tujuan = new S3Adapter(
    new S3Client({
      endpoint: b.AWS_ENDPOINT_URL_S3,
      region: b.AWS_REGION || 'ap-southeast-1',
      forcePathStyle: true,
      credentials: { accessKeyId: b.AWS_ACCESS_KEY_ID!, secretAccessKey: b.AWS_SECRET_ACCESS_KEY! },
    }),
  );

  const daftar = await sumber.list('');
  const sudah = new Map((await tujuan.list('')).map((o) => [o.key, o.size]));
  let salin = 0;
  let lewati = 0;
  let byte = 0;
  for (const o of daftar) {
    if (sudah.get(o.key) === o.size) {
      lewati++;
      continue;
    }
    const isi = await sumber.get(o.key);
    const ext = o.key.split('.').pop()?.toLowerCase() ?? '';
    await tujuan.put(o.key, isi, o.contentType || MIME[ext] || 'application/octet-stream', { upsert: true });
    salin++;
    byte += isi.length;
  }
  const akhir = await tujuan.list('');
  console.log(
    `Sumber ${daftar.length} berkas; disalin ${salin} (${(byte / 1024 / 1024).toFixed(1)} MB), dilewati ${lewati}; ` +
      `tujuan kini ${akhir.length} berkas.`,
  );
}

void utama().catch((e: unknown) => {
  console.error('GAGAL:', e instanceof Error ? e.message : e);
  process.exit(1);
});
