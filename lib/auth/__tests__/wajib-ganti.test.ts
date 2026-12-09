/**
 * ADR-081: password yang disetel pemiliknya sendiri (setelSandi, dipakai ganti password) mematikan
 * penanda wajib_ganti yang dinyalakan reset Admin. Butuh DB uji (hmif_uji).
 */
import { randomUUID } from 'node:crypto';

import { muatEnvUji } from '@/lib/testing/env-uji';
import { afterAll, describe, expect, it } from 'vitest';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!adaDb)('setelSandi dan wajib_ganti', () => {
  const id = randomUUID();

  afterAll(async () => {
    const { db } = await import('@/lib/db/client');
    await db.$executeRaw`DELETE FROM app_user WHERE id = ${id}::uuid`;
  });

  it('mematikan wajib_ganti dan menyimpan hash baru', async () => {
    const { db } = await import('@/lib/db/client');
    const { setelSandi } = await import('../session');
    const { verifikasiSandi } = await import('../sandi');
    const nim = `77370${Date.now().toString().slice(-5)}`;
    await db.$executeRaw`INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (${id}::uuid, 'Uji Wajib Ganti', ${nim}, ${`wajib-${nim}@uji.test`}, true)`;
    await db.$executeRaw`INSERT INTO kredensial (user_id, password_hash, wajib_ganti)
      VALUES (${id}::uuid, 'scrypt$16384$8$1$c2FsdHNhbHRzYWx0c2FsdA==$aGFzaGhhc2hoYXNoaGFzaA==', true)`;

    await setelSandi(id, 'BaruSekali9');

    const [k] = await db.$queryRaw<{ wajib_ganti: boolean; password_hash: string }[]>`
      SELECT wajib_ganti, password_hash FROM kredensial WHERE user_id = ${id}::uuid`;
    expect(k!.wajib_ganti).toBe(false);
    expect((await verifikasiSandi('BaruSekali9', k!.password_hash)).cocok).toBe(true);
  }, 30_000);
});
