'use client';

/**
 * useMasterGanttRealtime — memberi tahu pemanggil setiap proker/proker_lock atau progres kartu pada
 * periode berubah, plus status koneksinya.
 *
 * ADR-078: dulu langganan Supabase Realtime (kanal `proker:{periode_id}`); kini pemeriksaan sidik versi
 * berkala (`useVersiBerkala`) karena Neon tidak menyediakan realtime. Bentuk API untuk pemanggil sama,
 * hanya tanpa klien Supabase.
 *
 * Sumber: docs/ai/tasks/P3-proker-gantt.md T-076 · SYSTEM_DESIGN §13 · ADR-078
 */

import { kanalProker } from './channels';
import { useVersiBerkala, type StatusKoneksiRealtime } from './use-versi-berkala';

export type { StatusKoneksiRealtime } from './use-versi-berkala';

export interface OpsiMasterGanttRealtime {
  /** Periode aktif; `null` menunda pemeriksaan hingga tersedia. */
  periodeId: string | null;
  /** Dipanggil saat proker/lock/progres kartu berubah — pemanggil me-refetch. */
  onPerubahan: () => void;
  /** Perubahan status koneksi (untuk banner & indikator header). */
  onStatus?: (status: StatusKoneksiRealtime) => void;
}

export function useMasterGanttRealtime({ periodeId, onPerubahan, onStatus }: OpsiMasterGanttRealtime): void {
  useVersiBerkala({ kanal: periodeId ? kanalProker(periodeId) : null, onPerubahan, onStatus });
}
