'use client';

/**
 * usePencatat — pengenalan suara di peramban untuk notulensi otomatis (ADR-084).
 *
 * Hanya berjalan bila pencatatan rapat menyala, peserta sudah menyetujui, dan mikrofonnya menyala. Hasil final
 * dikumpulkan lalu dikirim ke `/api/rapat/[kode]/transkrip` tiap 10 detik (dan saat berhenti). Peramban tanpa
 * `SpeechRecognition` (mis. Firefox) melapor sekali lewat aksi `catat_tak_didukung` supaya host tahu.
 */
import { useEffect, useRef } from 'react';

import type { AksiMasukan } from './useSaluranRapat';

const JEDA_KIRIM_MS = 10_000;
const MAKS_POTONGAN = 30;

interface HasilPengenalan {
  isFinal: boolean;
  0: { transcript: string };
}
interface PeristiwaPengenalan {
  resultIndex: number;
  results: ArrayLike<HasilPengenalan>;
}
interface Pengenal {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: PeristiwaPengenalan) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
}
type KonstruktorPengenal = new () => Pengenal;

function konstruktor(): KonstruktorPengenal | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: KonstruktorPengenal; webkitSpeechRecognition?: KonstruktorPengenal };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function usePencatat({
  kode,
  aktif,
  micNyala,
  kirim,
}: {
  kode: string;
  aktif: boolean;
  micNyala: boolean;
  kirim: (aksi: AksiMasukan) => Promise<boolean>;
}): void {
  const antrean = useRef<Array<{ teks: string; mulai_pada: string }>>([]);
  const dilaporkan = useRef(false);

  useEffect(() => {
    if (!aktif) return;
    if (!konstruktor() && !dilaporkan.current) {
      dilaporkan.current = true;
      void kirim({ jenis: 'catat_tak_didukung' });
    }
  }, [aktif, kirim]);

  useEffect(() => {
    const Pengenal = konstruktor();
    if (!aktif || !micNyala || !Pengenal) return;
    let berhenti = false;
    const p = new Pengenal();
    p.lang = 'id-ID';
    p.continuous = true;
    p.interimResults = false;
    p.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        const teks = r[0].transcript.trim();
        if (r.isFinal && teks) antrean.current.push({ teks: teks.slice(0, 2000), mulai_pada: new Date().toISOString() });
      }
    };
    // Pengenal berhenti sendiri setelah hening; mulai lagi selama pencatatan masih menyala.
    p.onend = () => {
      if (!berhenti) {
        try {
          p.start();
        } catch {
          /* sudah berjalan */
        }
      }
    };
    p.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') berhenti = true;
    };
    try {
      p.start();
    } catch {
      /* izin ditolak atau sudah berjalan */
    }

    const kirimAntrean = () => {
      const potongan = antrean.current.splice(0, MAKS_POTONGAN);
      if (!potongan.length) return;
      void fetch(`/api/rapat/${kode}/transkrip`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ potongan }),
        keepalive: true,
      }).catch(() => {
        antrean.current.unshift(...potongan);
      });
    };
    const t = setInterval(kirimAntrean, JEDA_KIRIM_MS);
    return () => {
      berhenti = true;
      clearInterval(t);
      p.onend = null;
      try {
        p.stop();
      } catch {
        /* sudah berhenti */
      }
      kirimAntrean();
    };
  }, [aktif, micNyala, kode]);
}
