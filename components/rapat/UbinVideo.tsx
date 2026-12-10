'use client';

/** Elemen video/audio untuk satu MediaStream (ADR-084). `srcObject` tidak bisa lewat atribut JSX, jadi lewat ref. */
import { useEffect, useRef } from 'react';

export function UbinVideo({ aliran, cermin = false, label }: { aliran: MediaStream; cermin?: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== aliran) ref.current.srcObject = aliran;
  }, [aliran]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      aria-label={label}
      className={`absolute inset-0 size-full bg-black object-contain ${cermin ? '-scale-x-100' : ''}`}
    />
  );
}

/** Pemutar audio tak terlihat untuk setiap trek audio peserta lain. */
export function PemutarAudio({ aliran }: { aliran: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== aliran) el.srcObject = aliran;
    void el.play().catch(() => undefined);
  }, [aliran]);
  return <audio ref={ref} autoPlay className="hidden" />;
}
