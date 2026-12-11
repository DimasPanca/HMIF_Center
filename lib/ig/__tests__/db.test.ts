/**
 * Semua test DB Instagram (ADR-085) dalam satu berkas agar berjalan berurutan: ketiganya berbagi baris
 * kunci tunggal `ig_status` dan antrean global, sehingga berkas terpisah yang paralel saling mengklaim.
 * Hanya hmif_uji: `npm run uji -- npx vitest run lib/ig/__tests__/db.test.ts`.
 */
import { beforeAll } from 'vitest';

// Antrean global bisa berisi postingan asli dari `scripts/cek-ig-graph.ts` (uji nyata ke hmif_uji); klaim di
// suite antrean/jalan lalu mengambil baris itu. Kosongkan dulu — hanya di database uji.
beforeAll(async () => {
  const { db } = await import('@/lib/db/client');
  const [d] = await db.$queryRaw<{ nama: string }[]>`SELECT current_database()::text AS nama`;
  if (d?.nama !== 'hmif_uji') throw new Error(`Test DB Instagram hanya untuk hmif_uji, bukan ${d?.nama}.`);
  await db.$executeRaw`DELETE FROM ig_antrean`;
}, 60_000);

import './migrasi-db.suite';
import './antrean-db.suite';
import './jalan-db.suite';
import './panel-db.suite';
