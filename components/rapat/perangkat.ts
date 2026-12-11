'use client';

/**
 * Pembantu perangkat Rapat Daring (ADR-084): daftar mic/kamera/speaker, meter level suara (AnalyserNode), dan nada uji
 * speaker. Dipakai lobi pra-gabung dan dialog Pengaturan perangkat di dalam rapat.
 */
import { useEffect, useState } from 'react';

export interface DaftarPerangkat {
  mic: MediaDeviceInfo[];
  kamera: MediaDeviceInfo[];
  speaker: MediaDeviceInfo[];
}

const KOSONG: DaftarPerangkat = { mic: [], kamera: [], speaker: [] };

/** Peramban bisa memilih speaker keluaran (Chrome/Edge; Safari & Firefox belum). */
export function bisaPilihSpeaker(): boolean {
  return typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
}

/** Arahkan elemen audio ke speaker pilihan; diam saja bila tidak didukung atau perangkat sudah hilang. */
export async function arahkanSpeaker(el: HTMLMediaElement, id: string | undefined): Promise<void> {
  if (!id || !bisaPilihSpeaker()) return;
  const e = el as HTMLMediaElement & { setSinkId: (id: string) => Promise<void>; sinkId?: string };
  if (e.sinkId === id) return;
  await e.setSinkId(id).catch(() => undefined);
}

/**
 * Daftar perangkat, diperbarui saat perangkat dicolok/dicabut. Nama perangkat baru terbaca setelah izin diberikan;
 * naikkan `muatUlang` setelah izin didapat supaya label terisi.
 */
export function useDaftarPerangkat(muatUlang = 0): DaftarPerangkat {
  const [daftar, setDaftar] = useState<DaftarPerangkat>(KOSONG);
  useEffect(() => {
    const md = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (!md?.enumerateDevices) return;
    let hidup = true;
    const baca = async () => {
      const semua = await md.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
      if (!hidup) return;
      const jenis = (k: MediaDeviceKind) => semua.filter((d) => d.kind === k && d.deviceId);
      setDaftar({ mic: jenis('audioinput'), kamera: jenis('videoinput'), speaker: jenis('audiooutput') });
    };
    void baca();
    md.addEventListener('devicechange', baca);
    return () => {
      hidup = false;
      md.removeEventListener('devicechange', baca);
    };
  }, [muatUlang]);
  return daftar;
}

export function labelPerangkat(d: MediaDeviceInfo, i: number, jenis: 'Mikrofon' | 'Kamera' | 'Speaker'): string {
  if (d.deviceId === 'default') return `Bawaan sistem${d.label ? ` (${d.label.replace(/^Default - /, '')})` : ''}`;
  return d.label || `${jenis} ${i + 1}`;
}

let konteksBersama: AudioContext | null = null;
function konteksAudio(): AudioContext | null {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null;
  konteksBersama ??= new AudioContext();
  if (konteksBersama.state === 'suspended') void konteksBersama.resume().catch(() => undefined);
  return konteksBersama;
}

/** Level suara 0..1 dari trek mikrofon (≈10 kali per detik). 0 bila trek kosong/mati. */
export function useLevelSuara(trek: MediaStreamTrack | null): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!trek || trek.readyState !== 'live') {
      setLevel(0);
      return;
    }
    const ctx = konteksAudio();
    if (!ctx) return;
    const sumber = ctx.createMediaStreamSource(new MediaStream([trek]));
    const analis = ctx.createAnalyser();
    analis.fftSize = 512;
    sumber.connect(analis);
    const data = new Float32Array(analis.fftSize);
    let terakhir = 0;
    const t = setInterval(() => {
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      analis.getFloatTimeDomainData(data);
      let jumlah = 0;
      for (const v of data) jumlah += v * v;
      // RMS ucapan normal ≈ 0,02–0,15; dipetakan ke 0..1 dengan kurva akar supaya suara pelan tetap terlihat.
      const nilai = Math.min(1, Math.sqrt(Math.sqrt(jumlah / data.length)) * 1.6);
      if (Math.abs(nilai - terakhir) > 0.03) {
        terakhir = nilai;
        setLevel(nilai);
      }
    }, 100);
    return () => {
      clearInterval(t);
      sumber.disconnect();
      setLevel(0);
    };
  }, [trek]);
  return level;
}

/** Putar dua nada pendek ke speaker pilihan, untuk "Tes speaker". */
export async function putarNadaUji(idSpeaker?: string): Promise<void> {
  const ctx = new AudioContext();
  const tujuan = ctx.createMediaStreamDestination();
  const penguat = ctx.createGain();
  penguat.connect(tujuan);
  const t0 = ctx.currentTime + 0.05;
  for (const [i, frek] of [523.25, 783.99].entries()) {
    const osc = ctx.createOscillator();
    osc.frequency.value = frek;
    osc.connect(penguat);
    const mulai = t0 + i * 0.35;
    penguat.gain.setValueAtTime(0.0001, mulai);
    penguat.gain.exponentialRampToValueAtTime(0.25, mulai + 0.03);
    penguat.gain.exponentialRampToValueAtTime(0.0001, mulai + 0.3);
    osc.start(mulai);
    osc.stop(mulai + 0.32);
  }
  const el = new Audio();
  el.srcObject = tujuan.stream;
  await arahkanSpeaker(el, idSpeaker);
  await el.play();
  setTimeout(() => {
    el.srcObject = null;
    void ctx.close();
  }, 1200);
}
