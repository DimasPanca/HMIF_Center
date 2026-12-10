/**
 * Rapat Daring (ADR-084) — layanan inti terhadap DB uji (hmif_uji): buat, masuk, tamu, lobi, keadaan, akhiri, kuota.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Konteks } from '@/lib/auth/guard';
import { muatEnvUji } from '@/lib/testing/env-uji';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);

const HOST = randomUUID();
const LUAR = randomUUID();
const kodeDibuat: string[] = [];
let periodeId = '';

const konteks = (userId: string, nama: string, roles: string[]): Konteks =>
  ({
    sesi: { userId, email: `${userId}@uji.test`, namaLengkap: nama, isActive: true },
    periodeId,
    roles,
    departemenIds: [],
  }) as unknown as Konteks;

describe.skipIf(!adaDb)('layanan inti rapat daring', () => {
  beforeAll(async () => {
    const { db } = await import('@/lib/db/client');
    const [p] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM periode WHERE status = 'AKTIF' LIMIT 1`;
    periodeId = p!.id;
    const nim = Date.now().toString().slice(-8);
    for (const [id, n] of [[HOST, '1'], [LUAR, '2']] as const) {
      await db.$executeRaw`INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
        VALUES (${id}::uuid, ${`Uji Rapat ${n}`}, ${`9${n}${nim}`}, ${`${id}@uji.test`}, true)`;
    }
    const [d] = await db.$queryRaw<{ id: string }[]>`SELECT id::text FROM departemen WHERE kode = 'INT' LIMIT 1`;
    await db.$executeRaw`INSERT INTO user_role (user_id, periode_id, role, departemen_id)
      VALUES (${HOST}::uuid, ${periodeId}::uuid, 'ANGGOTA', ${d!.id}::uuid)`;
  }, 60_000);

  afterAll(async () => {
    const { db } = await import('@/lib/db/client');
    const { withServiceContext } = await import('@/lib/db/with-audit-context');
    await withServiceContext(async (tx) => {
      await tx.$executeRaw`DELETE FROM rapat WHERE kode = ANY(${kodeDibuat}::text[]) OR dibuat_oleh IN (${HOST}::uuid, ${LUAR}::uuid)`;
    });
    await db.$executeRaw`DELETE FROM user_role WHERE user_id IN (${HOST}::uuid, ${LUAR}::uuid)`;
    await db.$executeRaw`UPDATE app_user SET is_active = false WHERE id IN (${HOST}::uuid, ${LUAR}::uuid)`;
  }, 60_000);

  async function jalan<T>(fn: (tx: import('@/lib/db/with-audit-context').TxKlien) => Promise<T>): Promise<T> {
    const { withServiceContext } = await import('@/lib/db/with-audit-context');
    return withServiceContext(fn, { timeout: 30_000 });
  }

  async function rapatBaru(): Promise<string> {
    const s = await import('../service');
    const h = await jalan((tx) => s.buatRapat(tx, konteks(HOST, 'Uji Rapat 1', ['ANGGOTA']), { judul: 'Rapat Uji' }));
    if (!h.ok) throw new Error(h.pesan);
    kodeDibuat.push(h.nilai.kode);
    return h.nilai.kode;
  }

  it('pembuat masuk sebagai HOST; pengguna tanpa peran periode menunggu di lobi; masuk dua kali tetap satu baris', async () => {
    const s = await import('../service');
    const kode = await rapatBaru();
    const host = await jalan((tx) => s.masukPengurus(tx, konteks(HOST, 'Uji Rapat 1', ['ANGGOTA']), kode));
    expect(host).toMatchObject({ ok: true, nilai: { status: 'MASUK' } });
    const lagi = await jalan((tx) => s.masukPengurus(tx, konteks(HOST, 'Uji Rapat 1', ['ANGGOTA']), kode));
    expect(lagi.ok && host.ok && lagi.nilai.peserta_id === host.nilai.peserta_id).toBe(true);
    const luar = await jalan((tx) => s.masukPengurus(tx, konteks(LUAR, 'Uji Rapat 2', []), kode));
    expect(luar).toMatchObject({ ok: true, nilai: { status: 'LOBI' } });

    const k = await jalan((tx) => s.keadaan(tx, { jenis: 'PENGURUS', konteks: konteks(HOST, 'Uji Rapat 1', ['ANGGOTA']) }, kode, null, false));
    expect(k.ok).toBe(true);
    if (!k.ok) return;
    expect(k.nilai.saya.peran).toBe('HOST');
    expect(k.nilai.peserta?.map((p) => p.status).sort()).toEqual(['LOBI', 'MASUK']);
    expect(k.nilai.rapat.jeda_ms).toBe(2500);

    const k2 = await jalan((tx) =>
      s.keadaan(tx, { jenis: 'PENGURUS', konteks: konteks(HOST, 'Uji Rapat 1', ['ANGGOTA']) }, kode, k.nilai.kursor, false),
    );
    expect(k2.ok && k2.nilai.peserta).toBeNull();
    expect(k2.ok && k2.nilai.pesan).toEqual([]);
  }, 60_000);

  it('tamu bergabung ke lobi; token hanya sah untuk rapatnya; tamu lobi tidak melihat peserta', async () => {
    const s = await import('../service');
    const kode = await rapatBaru();
    const kodeLain = await rapatBaru();
    const g = await jalan((tx) => s.gabungTamu(tx, kode, { nama: 'Pak Andi' }));
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    const p = await jalan((tx) => s.pemanggilTamu(tx, kode, g.nilai.token));
    expect(p).toEqual({ jenis: 'TAMU', pesertaId: g.nilai.peserta_id, rapatId: expect.any(String) });
    expect(await jalan((tx) => s.pemanggilTamu(tx, kode, 'salah'))).toBeNull();
    expect(await jalan((tx) => s.pemanggilTamu(tx, kodeLain, g.nilai.token))).toBeNull();

    const k = await jalan((tx) => s.keadaan(tx, p!, kode, null, false));
    expect(k).toMatchObject({ ok: true, nilai: { saya: { status: 'LOBI' }, peserta: null, voting: null } });
  }, 60_000);

  it('peserta tanpa cek >25 detik ditandai keluar; rapat yang diakhiri mencatat perkiraan panggilan', async () => {
    const s = await import('../service');
    const kode = await rapatBaru();
    const kHost = konteks(HOST, 'Uji Rapat 1', ['ANGGOTA']);
    await jalan((tx) => s.masukPengurus(tx, kHost, kode));
    const g = await jalan((tx) => s.gabungTamu(tx, kode, { nama: 'Tamu Basi' }));
    if (!g.ok) throw new Error(g.pesan);
    await jalan((tx) => tx.$executeRaw`UPDATE rapat_peserta SET status = 'MASUK', terakhir_aktif = now() - interval '30 seconds',
      detik_hadir = 600 WHERE id = ${g.nilai.peserta_id}::uuid`);

    const k = await jalan((tx) => s.keadaan(tx, { jenis: 'PENGURUS', konteks: kHost }, kode, null, false));
    expect(k.ok && k.nilai.peserta?.find((x) => x.id === g.nilai.peserta_id)).toBeUndefined();

    const [r] = await jalan((tx) => tx.$queryRaw<{ id: string }[]>`SELECT id::text FROM rapat WHERE kode = ${kode}`);
    await jalan((tx) => s.akhiriRapat(tx, r!.id));
    const [a] = await jalan((tx) =>
      tx.$queryRaw<{ status: string; perkiraan_panggilan: number }[]>`SELECT status, perkiraan_panggilan FROM rapat WHERE kode = ${kode}`,
    );
    expect(a!.status).toBe('SELESAI');
    expect(a!.perkiraan_panggilan).toBeGreaterThanOrEqual(240);
    const masukLagi = await jalan((tx) => s.masukPengurus(tx, kHost, kode));
    expect(masukLagi).toMatchObject({ ok: false, kode: 'SELESAI' });

    // Tamu yang masih di halaman rapat harus bisa membaca bahwa rapat selesai, tetapi tidak bisa beraksi lagi.
    expect(await jalan((tx) => s.pemanggilTamu(tx, kode, g.nilai.token))).toBeNull();
    const baca = await jalan((tx) => s.pemanggilTamu(tx, kode, g.nilai.token, { bolehSelesai: true }));
    expect(baca).toMatchObject({ jenis: 'TAMU', pesertaId: g.nilai.peserta_id });
    const kTamu = await jalan((tx) => s.keadaan(tx, baca!, kode, null, false));
    expect(kTamu).toMatchObject({ ok: true, nilai: { rapat: { status: 'SELESAI' }, peserta: null } });
  }, 60_000);

  it('rapat penuh menolak peserta ke-101', async () => {
    const s = await import('../service');
    const kode = await rapatBaru();
    await jalan((tx) => tx.$executeRaw`INSERT INTO rapat_peserta (rapat_id, nama, status)
      SELECT r.id, 'Isi ' || g, 'MASUK' FROM rapat r, generate_series(1, 100) g WHERE r.kode = ${kode}`);
    const h = await jalan((tx) => s.masukPengurus(tx, konteks(HOST, 'Uji Rapat 1', ['ANGGOTA']), kode));
    expect(h).toMatchObject({ ok: false, kode: 'PENUH' });
  }, 60_000);

  it('kuota bulan ini ≥500 ribu menolak rapat baru', async () => {
    const s = await import('../service');
    const kode = await rapatBaru();
    await jalan((tx) => tx.$executeRaw`UPDATE rapat SET status = 'SELESAI', selesai_pada = now(), perkiraan_panggilan = 500000 WHERE kode = ${kode}`);
    const h = await jalan((tx) => s.buatRapat(tx, konteks(HOST, 'Uji Rapat 1', ['ANGGOTA']), { judul: 'Lagi' }));
    if (h.ok) kodeDibuat.push(h.nilai.kode);
    expect(h).toMatchObject({ ok: false, kode: 'KUOTA_HABIS' });
    await jalan((tx) => tx.$executeRaw`UPDATE rapat SET perkiraan_panggilan = 0 WHERE kode = ${kode}`);
  }, 60_000);
});
