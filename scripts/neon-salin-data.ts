/**
 * neon-salin-data — salin seluruh data skema public dari Supabase ke Neon (ADR-078).
 *
 *   npx tsx scripts/neon-salin-data.ts
 *
 * Sumber `.env.local.supabase` (cadangan env Supabase) HANYA DIBACA; tujuan `.env.neon` (Neon). Neon dikosongkan dulu (kecuali
 * `_migrasi`) karena migrasi mengisi data awal dengan ID acak. Trigger pengguna dimatikan selama penyalinan
 * (audit, updated_at, validasi tanggal, penolak TRUNCATE audit_log) supaya baris tersalin apa adanya; foreign
 * key tetap ditegakkan, jadi urutan tabel mengikuti graf FK. Jalankan ulang sesaat sebelum pindah.
 *
 * Tabel yang hanya ada di Neon (`kredensial`, `sesi_login` — migrasi 065) dilewati saat menyalin, lalu
 * `kredensial` diisi dari hash bcrypt `auth.users.encrypted_password` Supabase untuk setiap `app_user`, jadi
 * password lama tetap berlaku (diganti scrypt saat login pertama). Hash tidak pernah dicetak.
 */

import fs from 'node:fs';
import path from 'node:path';

import postgres from 'postgres';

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

async function utama(): Promise<void> {
  const eSup = bacaEnv('.env.local.supabase');
  const eNeon = bacaEnv('.env.neon');
  const urlSup = eSup.DIRECT_URL || eSup.DATABASE_URL || '';
  const urlNeon = eNeon.DIRECT_URL || '';
  if (!/\.neon\.tech\b/.test(urlNeon)) throw new Error('Tujuan (.env.neon) bukan Neon, berhenti.');
  if (!/supabase/.test(urlSup)) throw new Error('Sumber (.env.local.supabase) bukan Supabase, berhenti.');
  const sup = postgres(urlSup, { ssl: 'require', max: 1, onnotice: () => {} });
  const neon = postgres(urlNeon, { ssl: 'require', max: 1, onnotice: () => {} });
  try {
    const tabel = (
      await neon<{ nama: string }[]>`
        SELECT c.relname AS nama FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> '_migrasi' ORDER BY 1`
    ).map((r) => r.nama);
    const fk = await neon<{ anak: string; induk: string }[]>`
      SELECT cl.relname AS anak, cp.relname AS induk FROM pg_constraint k
      JOIN pg_class cl ON cl.oid = k.conrelid JOIN pg_class cp ON cp.oid = k.confrelid
      JOIN pg_namespace n ON n.oid = cl.relnamespace
      WHERE k.contype = 'f' AND n.nspname = 'public' AND cl.relname <> cp.relname`;
    const urut: string[] = [];
    const sisa = new Set(tabel);
    while (sisa.size) {
      const siap = [...sisa].filter((t) => !fk.some((f) => f.anak === t && sisa.has(f.induk)));
      if (!siap.length) throw new Error(`Siklus FK: ${[...sisa].join(', ')}`);
      for (const t of siap) {
        urut.push(t);
        sisa.delete(t);
      }
    }

    console.log(`Tabel: ${urut.length}. Mengosongkan Neon…`);
    for (const t of urut) await neon.unsafe(`ALTER TABLE public."${t}" DISABLE TRIGGER USER`);
    let total = 0;
    const ringkas: string[] = [];
    try {
      await neon.unsafe(`TRUNCATE ${urut.map((t) => `public."${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
      for (const t of urut) {
        const [ada] = await sup<{ ada: boolean }[]>`SELECT to_regclass(${`public."${t}"`}) IS NOT NULL AS ada`;
        if (!ada?.ada) continue;
        const [hasil] = await sup.unsafe<{ data: Record<string, unknown>[] }[]>(
          `SELECT coalesce(json_agg(x), '[]'::json) AS data FROM public."${t}" x`,
        );
        const baris = hasil?.data ?? [];
        if (!baris.length) continue;
        const kolom = (
          await neon<{ attname: string }[]>`
            SELECT attname FROM pg_attribute WHERE attrelid = ${`public."${t}"`}::regclass
            AND attnum > 0 AND NOT attisdropped AND attgenerated = '' ORDER BY attnum`
        ).map((r) => r.attname);
        const daftar = kolom.map((k) => `"${k}"`).join(', ');
        const masuk = (rows: Record<string, unknown>[]) =>
          neon.unsafe(
            `INSERT INTO public."${t}" (${daftar}) SELECT ${daftar} FROM json_populate_recordset(NULL::public."${t}", $1::json)`,
            [neon.json(rows as postgres.JSONValue)],
          );
        try {
          await masuk(baris);
        } catch (e) {
          // FK ke tabel sendiri (induk-anak di tabel yang sama): masukkan bertahap.
          if (!(e instanceof Error) || !/foreign key/i.test(e.message)) throw e;
          let antre = baris;
          for (let putaran = 0; antre.length && putaran < 20; putaran++) {
            const gagal: Record<string, unknown>[] = [];
            for (const r of antre) {
              try {
                await masuk([r]);
              } catch (e2) {
                if (e2 instanceof Error && /foreign key/i.test(e2.message)) gagal.push(r);
                else throw e2;
              }
            }
            if (gagal.length === antre.length) throw new Error(`${t}: FK tidak terpenuhi (${gagal.length} baris)`);
            antre = gagal;
          }
        }
        total += baris.length;
        ringkas.push(`${t}=${baris.length}`);
      }
    } finally {
      for (const t of urut) await neon.unsafe(`ALTER TABLE public."${t}" ENABLE TRIGGER USER`);
    }

    const seq = await neon<{ seq: string; tabel: string; kolom: string }[]>`
      SELECT s.relname AS seq, t.relname AS tabel, a.attname AS kolom
      FROM pg_class s JOIN pg_depend d ON d.objid = s.oid AND d.deptype IN ('a','i')
      JOIN pg_class t ON t.oid = d.refobjid JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
      JOIN pg_namespace n ON n.oid = s.relnamespace WHERE s.relkind = 'S' AND n.nspname = 'public'`;
    for (const s of seq)
      await neon.unsafe(
        `SELECT setval('public."${s.seq}"', coalesce((SELECT max("${s.kolom}") FROM public."${s.tabel}"), 0) + 1, false)`,
      );
    console.log(`Selesai: ${total} baris dari ${ringkas.length} tabel berisi; ${seq.length} sequence disetel.`);
    console.log(ringkas.join(' '));

    // Password lama: hash bcrypt Supabase Auth → kredensial (ADR-078).
    const adaKredensial = await neon<{ ada: boolean }[]>`SELECT to_regclass('public.kredensial') IS NOT NULL AS ada`;
    if (adaKredensial[0]?.ada) {
      const hash = await sup<{ id: string; h: string }[]>`
        SELECT id::text AS id, encrypted_password AS h FROM auth.users
        WHERE deleted_at IS NULL AND encrypted_password ~ '^[$]2[aby][$][0-9]{2}[$].{53}$'`;
      const r = await neon.unsafe(
        `INSERT INTO kredensial (user_id, password_hash)
         SELECT x.id::uuid, x.h FROM json_to_recordset($1::json) AS x(id text, h text)
         WHERE EXISTS (SELECT 1 FROM app_user a WHERE a.id = x.id::uuid)
         ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, diubah_at = now()`,
        [neon.json(hash as unknown as postgres.JSONValue)],
      );
      const [n] = await neon<{ n: number }[]>`SELECT count(*)::int AS n FROM app_user`;
      console.log(`Kredensial: ${r.count} dari ${n?.n ?? 0} app_user mendapat hash password lama.`);
    } else {
      console.log('Kredensial: tabel belum ada di Neon (migrasi 065 belum diterapkan) — dilewati.');
    }
  } finally {
    await sup.end();
    await neon.end();
  }
}

void utama().catch((e: unknown) => {
  console.error('GAGAL:', e instanceof Error ? e.message : e);
  process.exit(1);
});
