'use client';

/**
 * useVersiBerkala — pengganti langganan Supabase Realtime (ADR-078).
 *
 * Peramban menanyakan sidik kanal ke `/api/realtime/versi`. Bila sidik berubah dari yang terakhir dilihat,
 * `onPerubahan` dipanggil dan pemanggil memuat ulang datanya.
 *
 * Jeda adaptif: 1,5 detik selama pengguna aktif di tab ini (interaksi dalam 60 detik terakhir) — kontrak
 * realtime menuntut perubahan orang lain tampil < 3 detik (T-079 #5, T-082 #4) — dan 15 detik saat diam,
 * supaya tab yang ditinggal terbuka tidak membebani database dan kuota fungsi Vercel. Tidak bertanya saat
 * tab tersembunyi atau offline; begitu pengguna kembali (tab tampil, online, atau berinteraksi setelah diam),
 * langsung bertanya sekali.
 *
 * `onPerubahan`/`onStatus` disimpan di ref sehingga interval hanya dibuat ulang saat kanal berganti.
 */

import { useEffect, useRef } from 'react';

export type StatusKoneksiRealtime = 'menghubungkan' | 'terhubung' | 'terputus';

const JEDA_AKTIF_MS = 1500;
const JEDA_DIAM_MS = 15_000;
const BATAS_AKTIF_MS = 60_000;
const INTERAKSI = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'focus'] as const;

export function useVersiBerkala({
  kanal,
  onPerubahan,
  onStatus,
  jedaAktifMs = JEDA_AKTIF_MS,
  jedaDiamMs = JEDA_DIAM_MS,
}: {
  /** `null` menunda pemeriksaan (mis. periode belum diketahui). */
  kanal: string | null;
  onPerubahan: () => void;
  onStatus?: (status: StatusKoneksiRealtime) => void;
  jedaAktifMs?: number;
  jedaDiamMs?: number;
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
    let pemicu: ReturnType<typeof setTimeout> | undefined;
    let aktifPada = Date.now();
    let periksaPada = 0;
    statusRef.current?.('menghubungkan');

    const aktif = () => Date.now() - aktifPada < BATAS_AKTIF_MS;

    const periksa = async () => {
      if (berhenti || sedang || document.hidden || !navigator.onLine) return;
      sedang = true;
      periksaPada = Date.now();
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

    const jadwalkan = () => {
      if (berhenti) return;
      clearTimeout(pemicu);
      pemicu = setTimeout(() => {
        void periksa().finally(jadwalkan);
      }, aktif() ? jedaAktifMs : jedaDiamMs);
    };

    const segera = () => {
      void periksa();
      jadwalkan();
    };
    const tandaiAktif = () => {
      const tadinyaDiam = !aktif();
      aktifPada = Date.now();
      // Kembali dari diam: jangan tunggu sisa jeda 15 detik.
      if (tadinyaDiam && Date.now() - periksaPada > jedaAktifMs) segera();
    };

    for (const e of INTERAKSI) window.addEventListener(e, tandaiAktif, { passive: true });
    document.addEventListener('visibilitychange', segera);
    window.addEventListener('online', segera);
    segera();
    return () => {
      berhenti = true;
      clearTimeout(pemicu);
      for (const e of INTERAKSI) window.removeEventListener(e, tandaiAktif);
      document.removeEventListener('visibilitychange', segera);
      window.removeEventListener('online', segera);
    };
  }, [kanal, jedaAktifMs, jedaDiamMs]);
}
