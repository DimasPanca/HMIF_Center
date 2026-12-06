'use client';

/**
 * Pemantau kendala Kritis (T-082 #4) — dipasang di dashboard Ketua, Wakil, BPH, dan Admin. Setiap perubahan
 * kendala di periode berjalan memicu `router.refresh()`, sehingga kartu "Kendala kritis" diisi ulang dari
 * server tanpa muat ulang manual.
 *
 * ADR-078: dulu langganan Supabase Realtime; kini sidik versi berkala (`useVersiBerkala`, 1,5 detik saat aktif).
 */

import { useRouter } from 'next/navigation';

import { kanalKendalaKritis } from '@/lib/realtime/channels';
import { useVersiBerkala } from '@/lib/realtime/use-versi-berkala';

export function PantauKendalaKritis({ periodeId }: { periodeId: string }) {
  const router = useRouter();
  useVersiBerkala({ kanal: kanalKendalaKritis(periodeId), onPerubahan: () => router.refresh() });
  return null;
}
