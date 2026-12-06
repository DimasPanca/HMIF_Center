'use client';

/**
 * useVersiBerkala — pengganti langganan Supabase Realtime (ADR-078).
 *
 * Setiap `jedaMs` (bawaan 8 detik) peramban menanyakan sidik kanal ke `/api/realtime/versi`. Bila sidik
 * berubah dari yang terakhir dilihat, `onPerubahan` dipanggil dan pemanggil memuat ulang datanya. Tidak
 * bertanya saat tab tersembunyi atau peramban offline; begitu kembali, langsung bertanya sekali.
 *
 * `onPerubahan`/`onStatus` disimpan di ref sehingga interval hanya dibuat ulang saat kanal berganti.
 */

import { useEffect, useRef } from 'react';

export type StatusKoneksiRealtime = 'menghubungkan' | 'terhubung' | 'terputus';

export function useVersiBerkala({
  kanal,
  onPerubahan,
  onStatus,
  jedaMs = 8000,
}: {
  /** `null` menunda pemeriksaan (mis. periode belum diketahui). */
  kanal: string | null;
  onPerubahan: () => void;
  onStatus?: (status: StatusKoneksiRealtime) => void;
  jedaMs?: number;
}): void {
  const perubahanRef = useRef(onPerubahan);
  const statusRef = useRef(onStatus);
  useEffect(() => {
    perubahanRef.current = onPerubahan;
    statusRef.current = onStatus;
  });

  useEffect(() => {
    if (!kanal) return;
    let terakhir: string | null = null;
    let berhenti = false;
    let sedang = false;
    statusRef.current?.('menghubungkan');

    const periksa = async () => {
      if (berhenti || sedang || document.hidden || !navigator.onLine) return;
      sedang = true;
      try {
        const r = await fetch(`/api/realtime/versi?kanal=${encodeURIComponent(kanal)}`, { cache: 'no-store' });
        const j = (await r.json().catch(() => null)) as { ok?: boolean; data?: { versi?: string } } | null;
        const versi = r.ok && j?.ok ? j.data?.versi : undefined;
        if (berhenti) return;
        if (!versi) {
          statusRef.current?.('terputus');
          return;
        }
        statusRef.current?.('terhubung');
        if (terakhir !== null && versi !== terakhir) perubahanRef.current();
        terakhir = versi;
      } catch {
        if (!berhenti) statusRef.current?.('terputus');
      } finally {
        sedang = false;
      }
    };

    const id = setInterval(() => void periksa(), jedaMs);
    const segera = () => void periksa();
    document.addEventListener('visibilitychange', segera);
    window.addEventListener('online', segera);
    void periksa();
    return () => {
      berhenti = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', segera);
      window.removeEventListener('online', segera);
    };
  }, [kanal, jedaMs]);
}
