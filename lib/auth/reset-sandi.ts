/**
 * Reset password pengguna oleh Admin (ADR-081).
 *
 * Hash baru disimpan dengan `wajib_ganti = true` sehingga pengguna diarahkan ke /ganti-password saat
 * masuk dan Admin tidak mengetahui password akhirnya. Semua sesi pengguna diakhiri. Audit mencatat
 * pelaku, sasaran, dan jumlah sesi — tidak pernah password atau hash. Admin tidak bisa mereset akunnya
 * sendiri di sini (pakai Profil).
 */
import { z } from 'zod';

import type { TxKlien } from '@/lib/db/with-audit-context';

import type { Konteks } from './guard';
import { hashSandi } from './sandi';
import { kataSandi } from './skema-pengguna';

export const SkemaResetSandi = z.object({
  sandi_baru: kataSandi.max(128, 'Password maksimal 128 karakter.'),
});

export type KodeGagalReset = 'TIDAK_VALID' | 'TIDAK_DITEMUKAN' | 'TIDAK_BOLEH';

export const STATUS_GAGAL_RESET: Record<KodeGagalReset, number> = {
  TIDAK_VALID: 422,
  TIDAK_DITEMUKAN: 404,
  TIDAK_BOLEH: 403,
};

export type HasilReset =
  | { ok: true; nilai: { sesiDiakhiri: number } }
  | { ok: false; kode: KodeGagalReset; pesan: string };

export async function resetSandiOlehAdmin(tx: TxKlien, konteks: Konteks, userId: string, body: unknown): Promise<HasilReset> {
  if (userId === konteks.sesi.userId) {
    return { ok: false, kode: 'TIDAK_BOLEH', pesan: 'Untuk akun Anda sendiri, ganti password lewat Profil.' };
  }
  const p = SkemaResetSandi.safeParse(body);
  if (!p.success) return { ok: false, kode: 'TIDAK_VALID', pesan: p.error.issues[0]?.message ?? 'Password tidak valid.' };

  const [u] = await tx.$queryRaw<{ id: string; email: string }[]>`
    SELECT id::text, email FROM app_user WHERE id = ${userId}::uuid`;
  if (!u) return { ok: false, kode: 'TIDAK_DITEMUKAN', pesan: 'Pengguna tidak ditemukan.' };

  const hash = await hashSandi(p.data.sandi_baru);
  await tx.$executeRaw`
    INSERT INTO kredensial (user_id, password_hash, wajib_ganti, diubah_at) VALUES (${userId}::uuid, ${hash}, true, now())
    ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, wajib_ganti = true, diubah_at = now()`;
  const sesiDiakhiri = await tx.$executeRaw`DELETE FROM sesi_login WHERE user_id = ${userId}::uuid`;
  await tx.$executeRaw`
    INSERT INTO audit_log (user_id, periode_id, aksi, entitas, entitas_id, nilai_baru, ip_address, user_agent)
    VALUES (${konteks.sesi.userId}::uuid, ${konteks.periodeId || null}::uuid, 'RESET_PASSWORD', 'kredensial', ${userId},
            ${JSON.stringify({ email: u.email, sesi_diakhiri: sesiDiakhiri, wajib_ganti: true })}::jsonb,
            NULLIF(current_setting('app.ip', true), '')::inet, NULLIF(current_setting('app.user_agent', true), ''))`;
  return { ok: true, nilai: { sesiDiakhiri } };
}
