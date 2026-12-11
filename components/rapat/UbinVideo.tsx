'use client';

/** Elemen video/audio untuk satu MediaStream (ADR-084). `srcObject` tidak bisa lewat atribut JSX, jadi lewat ref. */
import { useEffect, useRef } from 'react';

import { arahkanSpeaker } from './perangkat';

export function UbinVideo({
  aliran,
  cermin = false,
  isi = false,
  label,
}: {
  aliran: MediaStream;
  cermin?: boolean;
  /** `object-cover` (kamera memenuhi ubin) alih-alih `object-contain` (layar utuh). */
  isi?: boolean;
  label: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== aliran) el.srcObject = aliran;
    void el.play().catch(() => undefined);
  }, [aliran]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      aria-label={label}
      className={`absolute inset-0 size-full bg-black ${isi ? 'object-cover' : 'object-contain'} ${cermin ? '-scale-x-100' : ''}`}
    />
  );
}

/**
 * Pemutar audio tak terlihat untuk setiap trek audio peserta lain. Bila peramban menolak memutar (kebijakan autoplay),
 * `onDiblokir` dipanggil supaya ruang rapat menampilkan tombol "Aktifkan suara"; pemutaran dicoba lagi saat trek
 * kembali bersuara. Speaker keluaran mengikuti pilihan pengguna (Chrome/Edge).
 */
export function PemutarAudio({
  aliran,
  speaker,
  onDiblokir,
}: {
  aliran: MediaStream;
  speaker?: string;
  onDiblokir: () => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const diblokirRef = useRef(onDiblokir);
  diblokirRef.current = onDiblokir;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== aliran) el.srcObject = aliran;
    const putar = () => {
      if (!el.paused) return;
      el.play().catch((e: unknown) => {
        if ((e as { name?: string }).name === 'NotAllowedError') diblokirRef.current();
      });
    };
    putar();
    const trek = aliran.getAudioTracks()[0];
    trek?.addEventListener('unmute', putar);
    return () => trek?.removeEventListener('unmute', putar);
  }, [aliran]);
  useEffect(() => {
    if (ref.current) void arahkanSpeaker(ref.current, speaker);
  }, [speaker, aliran]);
  return <audio ref={ref} autoPlay data-rapat-suara="" className="hidden" />;
}

/** Coba putar ulang semua audio rapat. Dipanggil dari klik pengguna ("Aktifkan suara"); true bila semua berhasil. */
export async function aktifkanSemuaSuara(): Promise<boolean> {
  const semua = [...document.querySelectorAll<HTMLAudioElement>('audio[data-rapat-suara]')];
  const hasil = await Promise.allSettled(semua.map((a) => a.play()));
  return hasil.every((h) => h.status === 'fulfilled');
}
