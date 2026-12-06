/**
 * seed-akun-departemen — akun uji Kadept + Anggota untuk keenam Ruang Departemen (docs/ai/AKUN_UJI.md).
 *
 *   npm run uji -- npm run seed:akun-departemen
 *
 * Hanya untuk DB Testing: ditolak bila targetnya produksi (`tolakBilaProduksi`) atau NODE_ENV=production.
 * Kata sandi semua akun = PASSWORD_UJI (e2e/fixtures/akun.ts). Peran diberikan di periode AKTIF; jalankan
 * `seed:e2e-auth` lebih dulu bila DB baru di-reset. Idempotent: akun yang sudah ada disetel ulang
 * kata sandinya dan perannya. Sejak ADR-078 cukup koneksi database (app_user + kredensial).
 */

import fs from 'node:fs';
import path from 'node:path';

import postgres from 'postgres';

import { idAkunUji, setelSandiUji } from './akun-uji';
import { tolakBilaProduksi } from './jaga-produksi';

const AKAR = path.resolve(import.meta.dirname, '..');
const NL = '\n';

export const AKUN_DEPARTEMEN = [
  { kode: 'INT', slug: 'int', nama: 'Internal', nim: ['3337229901', '3337229902'] },
  { kode: 'EKS', slug: 'eks', nama: 'Eksternal', nim: ['3337229903', '3337229904'] },
  { kode: 'KAD', slug: 'kad', nama: 'Kaderisasi', nim: ['3337229905', '3337229906'] },
  { kode: 'MIKAT', slug: 'mikat', nama: 'Minat Bakat', nim: ['3337229907', '3337229908'] },
  { kode: 'KOMINFO', slug: 'kom', nama: 'Kominfo', nim: ['3337229909', '3337229910'] },
  { kode: 'RND', slug: 'rnd', nama: 'RnD', nim: ['3337229911', '3337229912'] },
] as const;

function bacaEnv(): Record<string, string> {
  const berkas = path.join(AKAR, '.env.local');
  if (!fs.existsSync(berkas)) return {};
  const hasil: Record<string, string> = {};
  for (const baris of fs.readFileSync(berkas, 'utf8').split(/\r?\n/)) {
    const t = baris.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i !== -1) hasil[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return hasil;
}

async function main(): Promise<void> {
  const env = { ...bacaEnv(), ...process.env };
  if (env.NODE_ENV === 'production') {
    process.stderr.write(NL + '  Menolak berjalan dengan NODE_ENV=production.' + NL + NL);
    process.exit(1);
  }
  tolakBilaProduksi('seed:akun-departemen', env);

  const koneksi = env.DIRECT_URL ?? env.DATABASE_URL;
  if (!koneksi) {
    process.stderr.write(NL + '  Butuh DIRECT_URL (atau DATABASE_URL) database uji.' + NL + NL);
    process.exit(1);
  }

  const sql = postgres(koneksi, { ssl: 'require', max: 1, prepare: false, onnotice: () => {} });
  try {
    const [periode] = await sql<{ id: string }[]>`SELECT id FROM periode WHERE status = 'AKTIF'`;
    if (!periode) throw new Error('Tidak ada periode AKTIF. Jalankan seed:e2e-auth lebih dulu.');

    for (const d of AKUN_DEPARTEMEN) {
      const [dept] = await sql<{ id: string }[]>`SELECT id FROM departemen WHERE kode = ${d.kode}`;
      if (!dept) throw new Error(`Departemen ${d.kode} tidak ada.`);
      for (const [i, role] of (['KADEPT', 'ANGGOTA'] as const).entries()) {
        const email = `e2e-${d.slug}-${role === 'KADEPT' ? 'kadept' : 'anggota'}@uji.test`;
        const namaLengkap = `${role === 'KADEPT' ? 'Kadept' : 'Anggota'} ${d.nama} Uji`;
        const { id } = await idAkunUji(sql, email);
        await sql`
          INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
          VALUES (${id}, ${namaLengkap}, ${d.nim[i]!}, ${email}, true)
          ON CONFLICT (id) DO UPDATE SET is_active = true, nama_lengkap = EXCLUDED.nama_lengkap`;
        await setelSandiUji(sql, id);
        await sql`DELETE FROM user_role WHERE user_id = ${id} AND periode_id = ${periode.id}`;
        await sql`INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES (${id}, ${periode.id}, ${role}, ${dept.id})`;
        process.stdout.write(`    [siap]   ${email.padEnd(30)} ${role}` + NL);
      }
    }
    process.stdout.write(NL + '  Kata sandi semua akun: PASSWORD_UJI di e2e/fixtures/akun.ts' + NL);
  } finally {
    await sql.end();
  }
}

main().catch((e: unknown) => {
  process.stderr.write(NL + `  Gagal: ${e instanceof Error ? e.message : String(e)}` + NL + NL);
  process.exit(1);
});
