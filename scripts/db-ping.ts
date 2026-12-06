/**
 * db-ping — memverifikasi bahwa database Neon dan Neon Object Storage siap dipakai (ADR-078).
 *
 *   npx tsx scripts/db-ping.ts
 *
 * Memeriksa, masing-masing dengan kesimpulan LULUS / GAGAL / DILEWATI:
 *
 *   1. Koneksi Postgres hidup, versi >= 15, tiga extension wajib terpasang
 *   2. Tabel login mandiri (`kredensial`, `sesi_login`) ada
 *   3. Bucket privat & publik ada, dan bucket privat menolak akses tanpa tanda tangan
 *
 * Sumber: docs/ai/tasks/P0-prasyarat.md T-004 · docs/ai/ENV_SETUP.md · ADR-078
 */

import fs from 'node:fs';
import path from 'node:path';
import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import postgres from 'postgres';

type Hasil = 'LULUS' | 'GAGAL' | 'DILEWATI';
const laporan: { nama: string; hasil: Hasil; pesan: string }[] = [];

function catat(nama: string, hasil: Hasil, pesan: string) {
  laporan.push({ nama, hasil, pesan });
  const tanda = hasil === 'LULUS' ? '  OK  ' : hasil === 'GAGAL' ? ' GAGAL' : ' LEWAT';
  console.log(`  [${tanda}] ${nama}\n           ${pesan}`);
}

function bacaEnv(): Record<string, string> {
  const file = path.join(process.cwd(), '.env.local');
  const env: Record<string, string> = {};
  if (fs.existsSync(file)) {
    for (const baris of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const t = baris.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i === -1) continue;
      env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
  }
  for (const k of Object.keys(process.env)) {
    const v = process.env[k];
    if (v) env[k] = v;
  }
  return env;
}

async function cekBucket(env: Record<string, string>) {
  const driver = env.STORAGE_DRIVER || 's3';
  if (driver !== 's3') {
    catat('Bucket storage', 'DILEWATI', `STORAGE_DRIVER=${driver}, bukan s3`);
    return;
  }
  const endpoint = env.AWS_ENDPOINT_URL_S3;
  if (!endpoint || !env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) {
    catat('Bucket storage', 'GAGAL', 'AWS_ENDPOINT_URL_S3 / AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY belum diisi');
    return;
  }
  const privat = env.STORAGE_BUCKET_PRIVATE || 'hmif-private';
  const publik = env.STORAGE_BUCKET_PUBLIC || 'hmif-public';
  const s3 = new S3Client({
    endpoint,
    region: env.AWS_REGION || 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY },
  });
  try {
    for (const b of [privat, publik]) await s3.send(new HeadBucketCommand({ Bucket: b }));
    // Tanpa tanda tangan, daftar isi bucket privat harus ditolak (ADR-011).
    const r = await fetch(`${endpoint.replace(/\/+$/, '')}/${privat}?list-type=2`);
    if (r.ok) {
      catat('Bucket storage', 'GAGAL', `bucket "${privat}" dapat dibaca tanpa tanda tangan — nota akan bocor (ADR-011)`);
      return;
    }
    catat('Bucket storage', 'LULUS', `${privat} (menolak anonim, HTTP ${r.status}) dan ${publik} tersedia`);
  } catch (err) {
    catat('Bucket storage', 'GAGAL', (err as Error).name + ': ' + (err as Error).message);
  } finally {
    s3.destroy();
  }
}

async function cekPostgres(env: Record<string, string>) {
  const conn = env.DIRECT_URL || env.DATABASE_URL;
  if (!conn) {
    catat('Koneksi Postgres', 'DILEWATI', 'DIRECT_URL/DATABASE_URL belum diisi — butuh database password');
    catat('Extension wajib', 'DILEWATI', 'menunggu koneksi Postgres');
    return;
  }

  const sql = postgres(conn, { ssl: 'require', max: 1, idle_timeout: 5, connect_timeout: 15, prepare: false });
  try {
    const versi = (await sql`SHOW server_version`) as unknown as { server_version: string }[];
    const teks = versi[0]?.server_version ?? '0';
    const major = parseInt(teks, 10);
    if (major < 15) {
      catat('Koneksi Postgres', 'GAGAL', `versi ${major}, dibutuhkan minimal 15`);
    } else {
      catat('Koneksi Postgres', 'LULUS', `terhubung, PostgreSQL ${teks}`);
    }

    const ext = (await sql`
      SELECT extname FROM pg_extension
      WHERE extname IN ('uuid-ossp', 'btree_gist', 'pg_trgm')
      ORDER BY extname
    `) as unknown as { extname: string }[];
    const ada = ext.map((r) => r.extname);
    const kurang = ['btree_gist', 'pg_trgm', 'uuid-ossp'].filter((e) => !ada.includes(e));
    if (kurang.length) {
      catat(
        'Extension wajib',
        'GAGAL',
        `belum terpasang: ${kurang.join(', ')}` +
          (kurang.includes('btree_gist')
            ? ' — tanpa btree_gist seluruh anti-bentrok proker gagal (INV-09)'
            : '')
      );
    } else {
      catat('Extension wajib', 'LULUS', `terpasang: ${ada.join(', ')}`);
    }

    const tabel = (await sql`
      SELECT count(*)::int AS n FROM pg_tables
      WHERE schemaname = 'public' AND tablename IN ('kredensial', 'sesi_login')
    `) as unknown as { n: number }[];
    if (tabel[0]?.n === 2) catat('Tabel login mandiri', 'LULUS', 'kredensial dan sesi_login ada (ADR-078)');
    else catat('Tabel login mandiri', 'GAGAL', 'kredensial/sesi_login belum ada — jalankan npm run db:migrate');
  } catch (err) {
    catat('Koneksi Postgres', 'GAGAL', (err as Error).message);
    catat('Extension wajib', 'DILEWATI', 'koneksi gagal');
  } finally {
    await sql.end({ timeout: 5 }).catch(() => {});
  }
}

async function main() {
  const env = bacaEnv();
  console.log('\n  db-ping — HMIF Center (Neon, ADR-078)\n');

  await cekPostgres(env);
  await cekBucket(env);

  const gagal = laporan.filter((l) => l.hasil === 'GAGAL');
  const lewat = laporan.filter((l) => l.hasil === 'DILEWATI');
  console.log(
    `\n  Ringkasan: ${laporan.length - gagal.length - lewat.length} lulus, ${gagal.length} gagal, ${lewat.length} dilewati\n`
  );
  process.exit(gagal.length ? 1 : 0);
}

void main();
