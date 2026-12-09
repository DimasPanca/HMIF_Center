/**
 * impor-pengurus — Data Pengurus Kabinet (xlsx) → akun, peran, Data Pengurus, kontak darurat (ADR-079).
 *
 *   npx tsx --env-file=<env> scripts/impor-pengurus.ts --berkas "<data.xlsx>"            # simulasi saja
 *   npx tsx --env-file=<env> scripts/impor-pengurus.ts --berkas "<data.xlsx>" \
 *       --keluaran "<di luar repo>/Akun Pengurus.xlsx" --terapkan [--produksi] [--reset-sandi]
 *
 * Aturan:
 *   - Sumber = sheet per bagian (Topman + enam departemen); pemetaan di lib/pengurus/impor-kabinet.ts.
 *     Jabatan tak dikenal, NIM tidak sah, atau NIM ganda → berhenti sebelum menulis apa pun.
 *   - Login memakai NIM (ADR-079). Email akun baru = `<NIM>@hmif.test` (hanya pengenal internal).
 *   - Akun dicocokkan per NIM; bila tidak ada, per nama persis (mis. akun Ketua yang dibuat sebelum NIM
 *     aslinya diketahui). Akun yang sudah punya password TIDAK diubah passwordnya kecuali --reset-sandi.
 *   - Peran organisasi (KETUA/WAKIL/SEKUM/BENDUM/KADEPT/ANGGOTA) orang yang diimpor di periode aktif
 *     disamakan dengan berkas; ADMIN/BPH tidak disentuh. Satu transaksi: semua atau tidak sama sekali.
 *   - Password awal hanya ditulis ke berkas --keluaran (WAJIB di luar repo), tidak pernah ke layar.
 *   - Aman diulang (orang yang menyusul cukup ditambahkan ke berkas lalu impor ulang).
 */

import { randomInt, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import ExcelJS from 'exceljs';
import postgres from 'postgres';

import { hashSandi } from '../lib/auth/sandi';
import {
  KOLOM_BAWAAN,
  SHEET_BAGIAN,
  bacaBaris,
  buatSandiAwal,
  petaKolom,
  type MasalahBaris,
  type OrangKabinet,
} from '../lib/pengurus/impor-kabinet';
import { nilaiProduksi } from './jaga-produksi';

const AKAR_REPO = path.resolve(import.meta.dirname, '..');
const PERAN_ORGANISASI = ['KETUA', 'WAKIL', 'SEKUM', 'BENDUM', 'KADEPT', 'ANGGOTA'] as const;
const URUTAN_BAGIAN = ['topman', 'internal', 'eksternal', 'kaderisasi', 'mikat', 'kominfo', 'rnd'];

function arg(nama: string): string | undefined {
  const i = process.argv.indexOf(`--${nama}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const bendera = (nama: string) => process.argv.includes(`--${nama}`);

function gagal(pesan: string): never {
  console.error(`\nBERHENTI: ${pesan}\n`);
  process.exit(1);
}

async function bacaBerkas(berkas: string, namaDept: (kode: string) => string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(berkas);
  const orang: OrangKabinet[] = [];
  const masalah: MasalahBaris[] = [];
  const dibaca: string[] = [];
  for (const ws of wb.worksheets) {
    const kunci = ws.name.trim().toLowerCase();
    if (!(kunci in SHEET_BAGIAN)) continue;
    dibaca.push(ws.name);
    const kodeDept = SHEET_BAGIAN[kunci] ?? null;
    const baris: { no: number; sel: string[] }[] = [];
    ws.eachRow({ includeEmpty: false }, (row, no) => {
      const sel: string[] = [];
      for (let c = 1; c <= Math.max(row.cellCount, KOLOM_BAWAAN.length); c++) sel.push(row.getCell(c).text?.trim() ?? '');
      if (sel.some((x) => x)) baris.push({ no, sel });
    });
    if (baris.length === 0) continue;
    let kolom = petaKolom(baris[0]!.sel);
    let mulai = 1;
    if (!kolom) {
      // Judul rusak (mis. "#REF!"): pakai urutan kolom sheet bagian lain, yang sudah diperiksa sama.
      kolom = petaKolom(KOLOM_BAWAAN)!;
      mulai = /^\d{10}$/.test(baris[0]!.sel[kolom.nim] ?? '') ? 0 : 1;
    }
    for (const b of baris.slice(mulai)) {
      const h = bacaBaris(ws.name, b.no, b.sel, kolom, kodeDept, namaDept);
      if ('pesan' in h) masalah.push(h);
      else orang.push(h);
    }
  }
  const per = new Map<string, OrangKabinet>();
  for (const o of orang) {
    const ada = per.get(o.nim);
    if (ada) masalah.push({ sheet: o.sheet, baris: o.baris, pesan: `NIM ${o.nim} juga ada di ${ada.sheet} baris ${ada.baris}` });
    else per.set(o.nim, o);
  }
  return { orang: [...per.values()], masalah, dibaca };
}

async function main() {
  const berkas = arg('berkas');
  if (!berkas || !fs.existsSync(berkas)) gagal('--berkas <xlsx> wajib dan harus ada.');
  const terapkan = bendera('terapkan');
  const keluaran = arg('keluaran');
  if (terapkan) {
    if (!keluaran) gagal('--keluaran <xlsx> wajib bersama --terapkan (tempat password awal ditulis).');
    const abs = path.resolve(keluaran);
    if (abs.toLowerCase().startsWith(AKAR_REPO.toLowerCase() + path.sep)) gagal('--keluaran harus DI LUAR repo: berkasnya berisi password.');
    if (fs.existsSync(abs)) gagal(`--keluaran sudah ada (${abs}); pilih nama lain supaya password lama tidak tertimpa.`);
  }

  const url = process.env.DIRECT_URL;
  if (!url) gagal('DIRECT_URL tidak ada di env.');
  const produksi = nilaiProduksi(url);
  if (terapkan && produksi && !bendera('produksi')) gagal('Target adalah database PRODUKSI. Tambahkan --produksi bila memang disengaja.');
  const host = new URL(url).hostname.split('.')[0];
  const namaDb = new URL(url).pathname.slice(1);
  console.log(`Target: ${host}/${namaDb}${produksi ? '  (PRODUKSI)' : ''}  ·  mode: ${terapkan ? 'TERAPKAN' : 'simulasi'}`);

  const sql = postgres(url, { ssl: 'require', max: 1, onnotice: () => {} });
  try {
    const [periode] = await sql<{ id: string; nama: string }[]>`SELECT id::text, nama FROM periode WHERE status = 'AKTIF' LIMIT 1`;
    if (!periode) gagal('Tidak ada periode AKTIF.');
    const dept = await sql<{ id: string; kode: string; nama: string }[]>`SELECT id::text, kode, nama FROM departemen WHERE is_active`;
    const deptKode = new Map(dept.map((d) => [d.kode, d]));
    const namaDept = (kode: string) => deptKode.get(kode)?.nama ?? gagal(`Departemen ${kode} tidak ada di database.`);

    const { orang, masalah, dibaca } = await bacaBerkas(berkas!, namaDept);
    console.log(`Periode: ${periode.nama}  ·  sheet dibaca: ${dibaca.join(', ')}  ·  ${orang.length} orang`);
    if (masalah.length) {
      for (const m of masalah) console.error(`  ${m.sheet} baris ${m.baris}: ${m.pesan}`);
      gagal(`${masalah.length} baris bermasalah. Perbaiki berkasnya dulu.`);
    }
    const tanpaDarurat = orang.filter((o) => !o.darurat);
    const tanpaWa = orang.filter((o) => !o.whatsapp);
    if (tanpaDarurat.length) console.warn(`  Peringatan: ${tanpaDarurat.length} orang tanpa kontak darurat sah: ${tanpaDarurat.map((o) => o.nama).join(', ')}`);
    if (tanpaWa.length) console.warn(`  Peringatan: ${tanpaWa.length} orang tanpa nomor WhatsApp sah: ${tanpaWa.map((o) => o.nama).join(', ')}`);

    // Pencocokan akun.
    const akun = await sql<{ id: string; nim: string; nama_lengkap: string; email: string; is_active: boolean; ada_sandi: boolean }[]>`
      SELECT u.id::text, u.nim, u.nama_lengkap, u.email, u.is_active, (k.user_id IS NOT NULL) AS ada_sandi
      FROM app_user u LEFT JOIN kredensial k ON k.user_id = u.id`;
    const perNim = new Map<string, (typeof akun)[number]>();
    for (const a of akun) if (!perNim.has(a.nim) || a.is_active) perNim.set(a.nim, a);
    const perNama = new Map<string, (typeof akun)[number][]>();
    for (const a of akun) {
      const k = a.nama_lengkap.trim().toLowerCase().replace(/\s+/g, ' ');
      perNama.set(k, [...(perNama.get(k) ?? []), a]);
    }
    const emailTerpakai = new Set(akun.map((a) => a.email.toLowerCase()));
    const resetSandi = bendera('reset-sandi');

    type Rencana = { o: OrangKabinet; userId: string; baru: boolean; lewatNama: boolean; sandi: string | null; catatan: string };
    const rencana: Rencana[] = [];
    for (const o of orang) {
      let a = perNim.get(o.nim);
      let lewatNama = false;
      if (!a) {
        // Akun bernama sama yang NIM-nya bukan milik orang lain di berkas (mis. NIM sementara 0000000001).
        const kandidat = (perNama.get(o.nama.toLowerCase()) ?? []).filter((x) => !orang.some((p) => p.nim === x.nim));
        if (kandidat.length === 1) {
          a = kandidat[0];
          lewatNama = true;
        }
      }
      const baru = !a;
      if (baru && emailTerpakai.has(`${o.nim}@hmif.test`)) gagal(`Email ${o.nim}@hmif.test sudah dipakai akun lain.`);
      const perluSandi = baru || !a!.ada_sandi || resetSandi;
      rencana.push({
        o,
        userId: a?.id ?? randomUUID(),
        baru,
        lewatNama,
        sandi: perluSandi ? buatSandiAwal((n) => randomInt(n)) : null,
        catatan: baru ? 'Akun baru' : perluSandi ? 'Password direset' : `Password tetap (akun lama ${a!.email})`,
      });
    }

    // Ringkasan tanpa data pribadi.
    const hitung = new Map<string, number>();
    for (const r of rencana) {
      const k = `${r.o.posisi.role}${r.o.posisi.departemen ? `:${r.o.posisi.departemen}` : ''}`;
      hitung.set(k, (hitung.get(k) ?? 0) + 1);
    }
    console.log(`Peran: ${[...hitung].map(([k, n]) => `${k}=${n}`).join('  ')}`);
    console.log(`Akun: ${rencana.filter((r) => r.baru).length} baru, ${rencana.filter((r) => !r.baru).length} sudah ada` +
      ` (${rencana.filter((r) => r.lewatNama).map((r) => `${r.o.nama} dicocokkan lewat nama`).join('; ') || 'semua lewat NIM'}),` +
      ` ${rencana.filter((r) => r.sandi).length} password awal dibuat.`);
    if (!terapkan) {
      console.log('\nSimulasi selesai — tidak ada yang ditulis. Tambahkan --terapkan --keluaran "<xlsx di luar repo>" untuk menerapkan.');
      return;
    }

    // Berkas password ditulis DULU (nama sementara), transaksi menyusul; bila transaksi gagal, berkas dihapus.
    const abs = path.resolve(keluaran!);
    const sementara = `${abs}.sementara`;
    await tulisBerkasAkun(sementara, rencana, periode.nama, namaDept);

    const hash = new Map<string, string>();
    for (const r of rencana) if (r.sandi) hash.set(r.userId, await hashSandi(r.sandi));

    try {
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.user_agent', 'scripts/impor-pengurus.ts', true)`;
        await tx`SELECT set_config('app.periode_id', ${periode.id}, true)`;
        for (const r of rencana) {
          const { o } = r;
          const idDept = o.posisi.departemen ? deptKode.get(o.posisi.departemen)!.id : null;
          if (r.baru) {
            await tx`INSERT INTO app_user (id, nama_lengkap, nim, email, angkatan, no_hp, is_active)
                     VALUES (${r.userId}::uuid, ${o.nama}, ${o.nim}, ${`${o.nim}@hmif.test`}, ${o.angkatan}, ${o.whatsapp}, true)`;
          } else {
            await tx`UPDATE app_user SET nama_lengkap = ${o.nama}, nim = ${o.nim}, angkatan = ${o.angkatan},
                       no_hp = COALESCE(${o.whatsapp}, no_hp), is_active = true, updated_at = now()
                     WHERE id = ${r.userId}::uuid`;
          }
          await tx`DELETE FROM user_role
                   WHERE user_id = ${r.userId}::uuid AND periode_id = ${periode.id}::uuid
                     AND role = ANY(${PERAN_ORGANISASI as unknown as string[]}::role_code[])
                     AND NOT (role = ${o.posisi.role}::role_code AND departemen_id IS NOT DISTINCT FROM ${idDept}::uuid)`;
          await tx`INSERT INTO user_role (user_id, periode_id, role, departemen_id, jabatan_teks)
                   VALUES (${r.userId}::uuid, ${periode.id}::uuid, ${o.posisi.role}::role_code, ${idDept}::uuid, ${o.posisi.jabatan})
                   ON CONFLICT ON CONSTRAINT user_role_unik DO UPDATE SET jabatan_teks = EXCLUDED.jabatan_teks`;
          const [p] = await tx<{ id: string }[]>`
            INSERT INTO pengurus (periode_id, user_id, nama_lengkap, nim, jabatan, departemen_id, angkatan, is_aktif)
            VALUES (${periode.id}::uuid, ${r.userId}::uuid, ${o.nama}, ${o.nim}, ${o.posisi.jabatan}, ${idDept}::uuid, ${o.angkatan}, true)
            ON CONFLICT (periode_id, nim) DO UPDATE SET user_id = EXCLUDED.user_id, nama_lengkap = EXCLUDED.nama_lengkap,
              jabatan = EXCLUDED.jabatan, departemen_id = EXCLUDED.departemen_id, angkatan = EXCLUDED.angkatan, is_aktif = true
            RETURNING id::text`;
          if (o.darurat) {
            await tx`INSERT INTO pengurus_kontak_darurat (pengurus_id, nomor, nomor_2, nama_hubungan)
                     VALUES (${p!.id}::uuid, ${o.darurat.nomor}, ${o.darurat.nomor_2}, ${o.darurat.nama_hubungan})
                     ON CONFLICT (pengurus_id) DO UPDATE SET nomor = EXCLUDED.nomor, nomor_2 = EXCLUDED.nomor_2,
                       nama_hubungan = EXCLUDED.nama_hubungan, diubah_at = now()`;
          }
          const h = hash.get(r.userId);
          if (h) {
            await tx`INSERT INTO kredensial (user_id, password_hash) VALUES (${r.userId}::uuid, ${h})
                     ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, diubah_at = now()`;
            await tx`DELETE FROM sesi_login WHERE user_id = ${r.userId}::uuid`;
          }
        }
        // Ringkasan impor ke audit (tanpa isi data pribadi).
        await tx`INSERT INTO audit_log (user_id, periode_id, aksi, entitas, entitas_id, nilai_baru, user_agent)
                 VALUES (NULL, ${periode.id}::uuid, 'IMPORT', 'pengurus', NULL,
                         ${JSON.stringify({ sumber: path.basename(berkas!), orang: rencana.length, akun_baru: rencana.filter((r) => r.baru).length, password_dibuat: hash.size })}::jsonb,
                         'scripts/impor-pengurus.ts')`;
      });
    } catch (e) {
      fs.rmSync(sementara, { force: true });
      throw e;
    }
    fs.renameSync(sementara, abs);
    console.log(`\nSELESAI. ${rencana.length} pengurus diterapkan. Daftar akun + password awal: ${abs}`);
  } finally {
    await sql.end();
  }
}

async function tulisBerkasAkun(
  berkas: string,
  rencana: { o: OrangKabinet; sandi: string | null; catatan: string }[],
  namaPeriode: string,
  namaDept: (kode: string) => string,
) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Akun pengurus');
  ws.columns = [
    { header: 'No', key: 'no', width: 5 },
    { header: 'Nama', key: 'nama', width: 34 },
    { header: 'NIM (username)', key: 'nim', width: 16 },
    { header: 'Password awal', key: 'sandi', width: 16 },
    { header: 'Jabatan', key: 'jabatan', width: 46 },
    { header: 'Departemen', key: 'dept', width: 26 },
    { header: 'Peran di aplikasi', key: 'role', width: 16 },
    { header: 'Catatan', key: 'catatan', width: 40 },
  ];
  ws.getRow(1).font = { bold: true };
  const urut = [...rencana].sort(
    (a, b) =>
      URUTAN_BAGIAN.indexOf(a.o.sheet.toLowerCase()) - URUTAN_BAGIAN.indexOf(b.o.sheet.toLowerCase()) ||
      Number(b.o.posisi.role === 'KADEPT') - Number(a.o.posisi.role === 'KADEPT') ||
      a.o.nama.localeCompare(b.o.nama, 'id'),
  );
  urut.forEach((r, i) =>
    ws.addRow({
      no: i + 1,
      nama: r.o.nama,
      nim: r.o.nim,
      sandi: r.sandi ?? '(tidak berubah)',
      jabatan: r.o.posisi.jabatan,
      dept: r.o.posisi.departemen ? namaDept(r.o.posisi.departemen) : 'Pengurus Inti',
      role: r.o.posisi.role,
      catatan: r.catatan,
    }),
  );
  ws.getColumn('nim').numFmt = '@';
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  const info = wb.addWorksheet('Cara masuk');
  for (const baris of [
    [`Akun pengurus HMIF Center — ${namaPeriode}`],
    [''],
    ['Alamat', 'https://hmif-center.vercel.app/login'],
    ['Username', 'NIM (10 digit)'],
    ['Password', 'Password awal di sheet "Akun pengurus"'],
    ['Setelah masuk', 'Buka Profil → Ganti password, lalu ganti dengan password milik sendiri.'],
    [''],
    ['RAHASIA', 'Bagikan password ke pemiliknya masing-masing secara pribadi. Hapus berkas ini setelah semua dibagikan.'],
  ])
    info.addRow(baris);
  info.getColumn(1).width = 16;
  info.getColumn(2).width = 90;
  info.getRow(1).font = { bold: true, size: 13 };
  await wb.xlsx.writeFile(berkas);
}

void main().catch((e) => {
  console.error('GAGAL', e instanceof Error ? e.message : e);
  process.exit(1);
});
