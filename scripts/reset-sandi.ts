/**
 * reset-sandi — setel ulang password SATU akun dari terminal (jalan darurat bila lupa password).
 *
 *   npx tsx --env-file=.env.local scripts/reset-sandi.ts --akun <NIM atau email> [--produksi]
 *
 * Aturan:
 *   - Password baru diketik pemilik di terminal (tidak tampil, diketik dua kali). Di luar terminal
 *     (uji otomatis) dua baris dibaca dari stdin. Skrip tidak pernah menerimanya lewat argumen,
 *     berkas, atau env, dan tidak pernah mencetaknya.
 *   - Aturan password sama dengan aplikasi (`kataSandi`: minimal 8 karakter, ada huruf dan angka).
 *   - Hash scrypt yang sama dengan login (`hashSandi`). Semua sesi akun itu diakhiri.
 *   - Target produksi wajib `--produksi`. Satu transaksi + satu baris audit_log (tanpa isi password).
 */
import postgres from 'postgres';

import { hashSandi } from '../lib/auth/sandi';
import { kataSandi } from '../lib/auth/skema-pengguna';

import { nilaiProduksi } from './jaga-produksi';

function gagal(pesan: string): never {
  console.error(`Gagal: ${pesan}`);
  process.exit(1);
}

function arg(nama: string): string | undefined {
  const i = process.argv.indexOf(`--${nama}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** Baris stdin bila bukan terminal (mis. uji otomatis lewat pipa); dibaca sekali. */
let barisPipa: Promise<string[]> | null = null;
function bacaPipa(): Promise<string[]> {
  barisPipa ??= new Promise((selesai) => {
    let isi = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c: string) => (isi += c));
    process.stdin.on('end', () => selesai(isi.split(/\r?\n/)));
  });
  return barisPipa;
}

/** Baca satu baris dari terminal tanpa menampilkan ketikan (atau baris berikutnya dari pipa). */
async function tanyaTersembunyi(label: string): Promise<string> {
  const masuk = process.stdin;
  if (!masuk.isTTY) return (await bacaPipa()).shift() ?? '';
  process.stdout.write(label);
  return new Promise((selesai) => {
    let isi = '';
    masuk.setRawMode(true);
    masuk.resume();
    masuk.setEncoding('utf8');
    const baca = (potong: string) => {
      for (const c of potong) {
        if (c === '\r' || c === '\n') {
          masuk.setRawMode(false);
          masuk.pause();
          masuk.off('data', baca);
          process.stdout.write('\n');
          selesai(isi);
          return;
        }
        if (c === '\u0003') {
          masuk.setRawMode(false);
          process.stdout.write('\n');
          gagal('Dibatalkan.');
        }
        if (c === '\u0008' || c === '\u007f') isi = isi.slice(0, -1);
        else if (c >= ' ') isi += c;
      }
    };
    masuk.on('data', baca);
  });
}

async function main() {
  const akun = arg('akun')?.trim();
  if (!akun) gagal('Sebutkan akun: --akun <NIM atau email>.');

  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) gagal('DIRECT_URL/DATABASE_URL tidak ada di env (pakai --env-file).');
  const produksi = nilaiProduksi(url);
  if (produksi && !process.argv.includes('--produksi')) gagal('Target adalah database PRODUKSI. Tambahkan --produksi bila memang disengaja.');

  const sql = postgres(url, { ssl: 'require', max: 1, onnotice: () => {} });
  try {
    const [db] = await sql<{ d: string }[]>`SELECT current_database()::text AS d`;
    const kandidat = await sql<{ id: string; nama_lengkap: string; email: string; nim: string | null; is_active: boolean }[]>`
      SELECT id::text, nama_lengkap, email, nim, is_active FROM app_user
      WHERE lower(email) = lower(${akun}) OR nim = ${akun}
      ORDER BY is_active DESC`;
    const aktif = kandidat.filter((k) => k.is_active);
    if (kandidat.length === 0) gagal(`Akun ${akun} tidak ditemukan.`);
    if (aktif.length > 1) gagal(`Ada ${aktif.length} akun aktif untuk ${akun}; pakai email agar tidak ambigu.`);
    const u = aktif[0] ?? kandidat[0]!;
    console.log(`Database : ${db!.d}${produksi ? '  (PRODUKSI)' : ''}`);
    console.log(`Akun     : ${u.nama_lengkap} · ${u.nim ?? '-'} · ${u.email}${u.is_active ? '' : '  (NONAKTIF: aktifkan dulu lewat Admin agar bisa login)'}`);

    const sandi = await tanyaTersembunyi('Password baru (tidak tampil): ');
    const cek = kataSandi.safeParse(sandi);
    if (!cek.success) gagal(cek.error.issues[0]?.message ?? 'Password tidak memenuhi aturan.');
    if ((await tanyaTersembunyi('Ulangi password baru       : ')) !== sandi) gagal('Kedua ketikan tidak sama. Tidak ada yang diubah.');

    const hash = await hashSandi(sandi);
    await sql.begin(async (tx) => {
      await tx`INSERT INTO kredensial (user_id, password_hash, diubah_at) VALUES (${u.id}::uuid, ${hash}, now())
               ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, diubah_at = now()`;
      const sesi = await tx`DELETE FROM sesi_login WHERE user_id = ${u.id}::uuid`;
      const [periode] = await tx<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
      await tx`INSERT INTO audit_log (user_id, periode_id, aksi, entitas, entitas_id, nilai_baru, user_agent)
               VALUES (NULL, ${periode?.id ?? null}::uuid, 'UPDATE', 'kredensial', ${u.id},
                       ${JSON.stringify({ reset_sandi: true, sesi_diakhiri: sesi.count })}::jsonb, 'scripts/reset-sandi.ts')`;
      console.log(`Selesai. Password ${u.email} sudah diganti; ${sesi.count} sesi lama diakhiri.`);
    });
  } finally {
    await sql.end();
  }
}

void main().catch((e: unknown) => gagal(e instanceof Error ? e.message : String(e)));
