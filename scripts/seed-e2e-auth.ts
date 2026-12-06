/**
 * Menyiapkan akun uji untuk gate E2E login.
 *
 * Dijalankan SEKALI oleh pemegang kunci penuh:
 *
 *     npm run seed:e2e-auth
 *
 * Setelah itu akunnya menetap di database uji, dan `npm run test:e2e --
 * login` dapat dijalankan. Alasannya di `e2e/fixtures/akun.ts`.
 *
 * Sejak ADR-078 akun = baris `app_user` + `kredensial` (hash scrypt); cukup
 * DIRECT_URL, tanpa Admin API Supabase.
 *
 * Idempoten: dijalankan berkali-kali menghasilkan keadaan yang sama.
 * Perlu diulang setelah `npm run db:reset`, karena reset menghapus schema
 * `public` beserta `app_user`, `kredensial`, dan `periode`.
 *
 * Sumber: docs/ai/tasks/P1-fondasi.md T-045 · PRD F-1.1
 */

import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

import { AKUN, NAMA_PERIODE_UJI } from '../e2e/fixtures/akun';
import { idAkunUji, setelSandiUji } from './akun-uji';
import { tolakBilaProduksi } from './jaga-produksi';

const AKAR = path.resolve(import.meta.dirname, '..');
const NL = '\n';
const tulis = (s: string): void => {
  process.stdout.write(s + NL);
};

function bacaEnv(): Record<string, string> {
  const berkas = path.join(AKAR, '.env.local');
  if (!fs.existsSync(berkas)) return {};
  const hasil: Record<string, string> = {};
  for (const baris of fs.readFileSync(berkas, 'utf8').split(/\r?\n/)) {
    const t = baris.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i === -1) continue;
    hasil[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return hasil;
}

async function main(): Promise<void> {
  const env = { ...bacaEnv(), ...process.env };

  // Akun uji berpassword tetap tidak boleh pernah lahir di produksi.
  if (env.NODE_ENV === 'production') {
    process.stderr.write(
      NL + '  Menolak berjalan dengan NODE_ENV=production.' +
        NL + '  Skrip ini membuat akun berpassword yang diketahui umum.' + NL + NL,
    );
    process.exit(1);
  }

  tolakBilaProduksi('seed:e2e-auth', env);

  const koneksi = env.DIRECT_URL ?? env.DATABASE_URL;
  if (!koneksi) {
    process.stderr.write(NL + '  Butuh DIRECT_URL (atau DATABASE_URL) database uji.' + NL + NL);
    process.exit(1);
  }

  tulis('');
  tulis('  seed:e2e-auth — akun uji untuk gate login');
  tulis('');

  const sql = postgres(koneksi, { ssl: 'require', max: 1, connect_timeout: 30, prepare: false, onnotice: () => {} });

  try {
    // --- periode aktif ----------------------------------------------------
    // Tanpa ini, login akun yang benar pun ditolak TIDAK_ADA_PERIODE dan
    // seluruh skenario jalur bahagia gagal karena sebab yang tidak diuji.
    const aktif = await sql<{ id: string; nama: string }[]>`
      SELECT id, nama FROM periode WHERE status = 'AKTIF' LIMIT 1
    `;

    let periodeId: string;
    if (aktif[0]) {
      periodeId = aktif[0].id;
      tulis(`    [ada]    periode aktif "${aktif[0].nama}" dipakai apa adanya`);
    } else {
      const baru = await sql<{ id: string }[]>`
        INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
        VALUES (${NAMA_PERIODE_UJI}, '2026-09-01', '2027-08-31', 'PERSIAPAN')
        ON CONFLICT DO NOTHING
        RETURNING id
      `;
      const id =
        baru[0]?.id ??
        (await sql<{ id: string }[]>`SELECT id FROM periode WHERE nama = ${NAMA_PERIODE_UJI}`)[0]!
          .id;
      await sql`SELECT aktifkan_periode(${id}::uuid)`;
      periodeId = id;
      tulis(`    [buat]   periode "${NAMA_PERIODE_UJI}" dibuat dan diaktifkan`);
    }

    const dept = await sql<{ id: string }[]>`SELECT id FROM departemen ORDER BY urutan LIMIT 1`;
    if (!dept[0]) {
      throw new Error('Tidak ada departemen. Jalankan `npm run db:reset` lebih dulu.');
    }

    // --- akun --------------------------------------------------------------
    for (const [kunci, a] of Object.entries(AKUN)) {
      const { id: userId, baru } = await idAkunUji(sql, a.email);

      if (a.role === null) {
        // Sengaja TIDAK dibuatkan baris app_user — itulah yang diuji. Tanpa app_user tidak ada
        // kredensial (FK), jadi login-nya harus tak dapat dibedakan dari password salah.
        if (!baru) {
          await sql`DELETE FROM user_role WHERE user_id = ${userId}::uuid`;
          await sql`DELETE FROM app_user  WHERE id      = ${userId}::uuid`;
        }
        tulis(`    [ada ]   ${a.email.padEnd(28)} tanpa app_user (sengaja)`);
        continue;
      }

      await sql`
        INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
        VALUES (${userId}::uuid, ${a.namaLengkap}, ${a.nim}, ${a.email}, ${a.aktif})
        ON CONFLICT (id) DO UPDATE
          SET nama_lengkap = EXCLUDED.nama_lengkap,
              is_active    = EXCLUDED.is_active
      `;
      await setelSandiUji(sql, userId);

      // ANGGOTA dan KADEPT melekat pada satu departemen (CONSTRAINT
      // `role_dept_wajib`, migrasi 003); role lintas-organisasi tidak boleh
      // punya departemen. Tanpa cabang KADEPT ini, INSERT-nya melanggar CHECK.
      const perluDept = (r: string): boolean => r === 'ANGGOTA' || r === 'KADEPT';
      for (const role of [a.role, ...(a.rolesTambahan ?? [])]) {
        await sql`
          INSERT INTO user_role (user_id, periode_id, role, departemen_id)
          VALUES (${userId}::uuid, ${periodeId}::uuid, ${role}::role_code,
                  ${perluDept(role) ? dept[0].id : null}::uuid)
          ON CONFLICT DO NOTHING
        `;
      }

      tulis(
        `    [${baru ? 'buat' : 'ada '}]   ${a.email.padEnd(28)}` +
          `${a.role.padEnd(9)}${a.aktif ? 'aktif' : 'NONAKTIF'}  (${kunci})`,
      );
    }

    tulis('');
    tulis('    password seluruh akun: PASSWORD_UJI di e2e/fixtures/akun.ts');
    tulis('');
    tulis('  [ OK ] Siap. Jalankan: npm run test:e2e -- login');
    tulis('');
  } finally {
    await sql.end();
  }
}

main().catch((e: unknown) => {
  process.stderr.write(
    NL + `  seed:e2e-auth gagal: ${e instanceof Error ? e.message : String(e)}` + NL + NL,
  );
  process.exit(1);
});
