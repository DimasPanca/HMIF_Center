/**
 * seed-akun-departemen — akun uji Kadept + Anggota untuk keenam Ruang Departemen (docs/ai/AKUN_UJI.md).
 *
 *   npm run uji -- npm run seed:akun-departemen
 *
 * Hanya untuk DB Testing: ditolak bila targetnya produksi (`tolakBilaProduksi`) atau NODE_ENV=production.
 * Kata sandi semua akun = PASSWORD_UJI (e2e/fixtures/akun.ts). Peran diberikan di periode AKTIF; jalankan
 * `seed:e2e-auth` lebih dulu bila DB baru di-reset. Idempotent: akun yang sudah ada disetel ulang
 * kata sandinya dan perannya.
 */

import fs from 'node:fs';
import path from 'node:path';

import postgres from 'postgres';

import { PASSWORD_UJI } from '../e2e/fixtures/akun';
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

  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = env.SUPABASE_SECRET_KEY;
  const koneksi = env.DIRECT_URL ?? env.DATABASE_URL;
  if (!url || !secret || !koneksi) {
    process.stderr.write(
      NL + '  Butuh NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, dan DIRECT_URL.' + NL + NL,
    );
    process.exit(1);
  }

  const kepala = {
    apikey: secret,
    Authorization: `Bearer ${secret}`,
    'Content-Type': 'application/json',
  };
  const sql = postgres(koneksi, { ssl: 'require', max: 1, prepare: false, onnotice: () => {} });
  try {
    const [periode] = await sql<{ id: string }[]>`SELECT id FROM periode WHERE status = 'AKTIF'`;
    if (!periode) throw new Error('Tidak ada periode AKTIF. Jalankan seed:e2e-auth lebih dulu.');

    const r = await fetch(`${url}/auth/v1/admin/users?per_page=1000`, { headers: kepala });
    if (!r.ok) throw new Error(`Gagal membaca pengguna auth: ${r.status}`);
    const ada = new Map(
      ((await r.json()) as { users?: { id: string; email: string }[] }).users?.map((u) => [
        u.email.toLowerCase(),
        u.id,
      ]) ?? [],
    );

    for (const d of AKUN_DEPARTEMEN) {
      const [dept] = await sql<{ id: string }[]>`SELECT id FROM departemen WHERE kode = ${d.kode}`;
      if (!dept) throw new Error(`Departemen ${d.kode} tidak ada.`);
      for (const [i, role] of (['KADEPT', 'ANGGOTA'] as const).entries()) {
        const email = `e2e-${d.slug}-${role === 'KADEPT' ? 'kadept' : 'anggota'}@uji.test`;
        const namaLengkap = `${role === 'KADEPT' ? 'Kadept' : 'Anggota'} ${d.nama} Uji`;
        let id = ada.get(email);
        if (id) {
          const u = await fetch(`${url}/auth/v1/admin/users/${id}`, {
            method: 'PUT',
            headers: kepala,
            body: JSON.stringify({ password: PASSWORD_UJI, email_confirm: true }),
          });
          if (!u.ok) throw new Error(`Gagal memperbarui ${email}: ${u.status}`);
        } else {
          const u = await fetch(`${url}/auth/v1/admin/users`, {
            method: 'POST',
            headers: kepala,
            body: JSON.stringify({ email, password: PASSWORD_UJI, email_confirm: true }),
          });
          const j = (await u.json()) as { id?: string };
          if (!u.ok || !j.id) throw new Error(`Gagal membuat ${email}: ${u.status}`);
          id = j.id;
        }
        await sql`
          INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
          VALUES (${id}, ${namaLengkap}, ${d.nim[i]!}, ${email}, true)
          ON CONFLICT (id) DO UPDATE SET is_active = true, nama_lengkap = EXCLUDED.nama_lengkap`;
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
