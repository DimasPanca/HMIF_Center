/**
 * neon-shim — memasang supabase/neon/000_shim_neon.sql ke database Neon (ADR-078).
 *
 *   npx tsx --env-file=.env.neon scripts/neon-shim.ts
 *
 * Ditolak bila koneksinya bukan Neon, supaya tidak pernah menimpa auth.uid() milik Supabase.
 */

import fs from 'node:fs';
import path from 'node:path';

import postgres from 'postgres';

async function utama(): Promise<void> {
  const conn = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!conn) throw new Error('DIRECT_URL/DATABASE_URL belum diisi (pakai --env-file=.env.neon).');
  if (!/\.neon\.tech\b/.test(conn)) {
    process.stderr.write('\n  DITOLAK: koneksi ini bukan Neon. Shim hanya untuk Neon.\n\n');
    process.exit(1);
  }
  const isi = fs.readFileSync(path.join(process.cwd(), 'supabase', 'neon', '000_shim_neon.sql'), 'utf8');
  const sql = postgres(conn, { ssl: 'require', max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(isi);
    const [r] = await sql`
      SELECT (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role'))::int AS peran,
             to_regprocedure('auth.uid()') IS NOT NULL AS auth_uid`;
    console.log(`  Shim Neon terpasang: ${r!.peran} peran, auth.uid() ${r!.auth_uid ? 'ada' : 'TIDAK ADA'}.`);
  } finally {
    await sql.end();
  }
}

void utama().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
