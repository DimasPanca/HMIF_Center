'use client';

/**
 * Lobi pra-gabung Rapat Daring (ADR-084): pratinjau kamera, meter mikrofon, pilihan perangkat, tes speaker, lalu tombol
 * masuk (pengurus) atau form nama (tamu). Mic & kamera mati secara bawaan; izin peramban baru diminta saat peserta
 * menyalakannya, supaya yang hanya mendengar tidak diganggu. Trek pratinjau dihentikan saat lobi ditutup; ruang rapat
 * mengambil ulang perangkat yang sama (izin sudah diberikan, jadi tanpa pertanyaan lagi).
 * Test id: rapat-pratinjau, rapat-lobi-video.
 */
import { Mic, MicOff, Settings2, Video, VideoOff } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { pesanGalatPerangkat } from '@/lib/rapat/koneksi';

import { MeterSuara, PilihPerangkat } from './PilihPerangkat';
import type { PilihanPerangkat } from './useMediaRapat';

type Nilai = { mic: boolean; kamera: boolean };

async function ambilTrek(jenis: 'audio' | 'video', id?: string): Promise<MediaStreamTrack> {
  if (!navigator.mediaDevices?.getUserMedia)
    throw Object.assign(new Error('tidak didukung'), { name: 'TidakDidukung' });
  const c: MediaTrackConstraints = id ? { deviceId: { exact: id } } : {};
  const s = await navigator.mediaDevices.getUserMedia(
    jenis === 'audio'
      ? { audio: { ...c, echoCancellation: true, noiseSuppression: true } }
      : { video: c },
  );
  const t = s.getTracks()[0];
  if (!t) throw Object.assign(new Error('tanpa trek'), { name: 'NotFoundError' });
  return t;
}

/** Trek pratinjau satu jenis perangkat: hidup selama `nyala`, diganti saat perangkat pilihan berubah. */
function useTrekPratinjau(
  jenis: 'audio' | 'video',
  nyala: boolean,
  id: string | undefined,
  onGagal: (pesan: string) => void,
) {
  const [trek, setTrek] = useState<MediaStreamTrack | null>(null);
  const gagalRef = useRef(onGagal);
  gagalRef.current = onGagal;
  useEffect(() => {
    if (!nyala) return;
    let hidup = true;
    let milik: MediaStreamTrack | null = null;
    ambilTrek(jenis, id)
      .then((t) => {
        if (!hidup) return t.stop();
        milik = t;
        setTrek(t);
      })
      .catch((e: unknown) => {
        if (hidup)
          gagalRef.current(
            pesanGalatPerangkat(
              (e as { name?: string }).name,
              jenis === 'audio' ? 'mic' : 'kamera',
            ),
          );
      });
    return () => {
      hidup = false;
      milik?.stop();
      setTrek(null);
    };
  }, [jenis, nyala, id]);
  return trek;
}

export function LobiRapat({
  kode,
  judul,
  nilai,
  onUbah,
  pilihan,
  onPilihan,
  catatan,
  children,
}: {
  kode: string;
  judul: string;
  nilai: Nilai;
  onUbah: (n: Nilai) => void;
  pilihan: PilihanPerangkat;
  onPilihan: (p: PilihanPerangkat) => void;
  /** Pesan di atas tombol (mis. "Anda sudah keluar dari rapat"). */
  catatan?: ReactNode;
  /** Tombol masuk / form tamu. */
  children: ReactNode;
}) {
  const [galat, setGalat] = useState<string | null>(null);
  const [atur, setAtur] = useState(false);
  const trekMic = useTrekPratinjau('audio', nilai.mic, pilihan.mic, (p) => {
    setGalat(p);
    onUbah({ ...nilai, mic: false });
  });
  const trekKamera = useTrekPratinjau('video', nilai.kamera, pilihan.kamera, (p) => {
    setGalat(p);
    onUbah({ ...nilai, kamera: false });
  });
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = trekKamera ? new MediaStream([trekKamera]) : null;
  }, [trekKamera]);
  // Label perangkat baru terbaca setelah izin diberikan.
  const muatUlang = (trekMic ? 1 : 0) + (trekKamera ? 2 : 0);

  const ubah = (u: Partial<Nilai>) => {
    setGalat(null);
    onUbah({ ...nilai, ...u });
  };

  return (
    <div className="@container w-full">
      <div
        data-testid="rapat-pratinjau"
        className="mx-auto grid w-full max-w-5xl gap-6 p-4 @md:p-6 @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:items-start @3xl:py-10"
      >
        <section aria-label="Pratinjau perangkat" className="space-y-3">
          <div
            data-testid="rapat-lobi-video"
            className="relative flex aspect-video items-center justify-center overflow-hidden rounded-[12px] border border-default bg-[var(--bg-inset)]"
          >
            <video
              ref={video}
              autoPlay
              playsInline
              muted
              aria-label="Pratinjau kamera Anda"
              className={`absolute inset-0 size-full -scale-x-100 object-cover ${trekKamera ? '' : 'hidden'}`}
            />
            {!trekKamera && (
              <p className="px-6 text-center text-[14px] text-secondary">
                {nilai.kamera ? 'Menyalakan kamera…' : 'Kamera mati'}
              </p>
            )}
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 p-3">
              <Button
                variant={nilai.mic ? 'secondary' : 'danger'}
                size="icon"
                className="size-10 rounded-full"
                aria-pressed={nilai.mic}
                aria-label={nilai.mic ? 'Matikan mikrofon' : 'Nyalakan mikrofon'}
                title={nilai.mic ? 'Matikan mikrofon' : 'Nyalakan mikrofon'}
                onClick={() => ubah({ mic: !nilai.mic })}
              >
                {nilai.mic ? (
                  <Mic className="size-[18px]" aria-hidden="true" />
                ) : (
                  <MicOff className="size-[18px]" aria-hidden="true" />
                )}
              </Button>
              <Button
                variant={nilai.kamera ? 'secondary' : 'danger'}
                size="icon"
                className="size-10 rounded-full"
                aria-pressed={nilai.kamera}
                aria-label={nilai.kamera ? 'Matikan kamera' : 'Nyalakan kamera'}
                title={nilai.kamera ? 'Matikan kamera' : 'Nyalakan kamera'}
                onClick={() => ubah({ kamera: !nilai.kamera })}
              >
                {nilai.kamera ? (
                  <Video className="size-[18px]" aria-hidden="true" />
                ) : (
                  <VideoOff className="size-[18px]" aria-hidden="true" />
                )}
              </Button>
              <Button
                variant="secondary"
                size="icon"
                className="size-10 rounded-full"
                aria-label="Pengaturan perangkat"
                title="Pengaturan perangkat"
                onClick={() => setAtur(true)}
              >
                <Settings2 className="size-[18px]" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className="flex min-h-5 items-center gap-3 text-[13px] text-secondary">
            {trekMic ? (
              <>
                <span className="shrink-0">Mikrofon</span>
                <div className="w-40">
                  <MeterSuara trek={trekMic} />
                </div>
              </>
            ) : (
              <span>
                {nilai.mic
                  ? 'Menyalakan mikrofon…'
                  : 'Mikrofon mati — Anda tetap bisa mendengar dan chat.'}
              </span>
            )}
          </div>
          {galat && (
            <p
              role="alert"
              className="rounded-[8px] border border-default bg-[var(--danger-subtle)] px-3 py-2 text-[13px] text-primary"
            >
              {galat}
            </p>
          )}
        </section>

        <section
          aria-labelledby="judul-rapat-lobi"
          className="space-y-4 rounded-[12px] border border-default bg-panel p-5"
        >
          <div className="space-y-1">
            <p className="font-mono text-[12px] text-secondary">{kode}</p>
            <h1
              id="judul-rapat-lobi"
              className="text-xl font-semibold tracking-[-0.01em] text-balance"
            >
              {judul}
            </h1>
            <p className="text-[13px] text-secondary">Periksa mikrofon dan kamera, lalu masuk.</p>
          </div>
          {catatan}
          {children}
        </section>

        <Dialog open={atur} onOpenChange={setAtur}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Pengaturan perangkat</DialogTitle>
              <DialogDescription>
                Pilih mikrofon, kamera, dan speaker yang dipakai di rapat.
              </DialogDescription>
            </DialogHeader>
            <PilihPerangkat
              pilihan={pilihan}
              onPilih={(jenis, id) => onPilihan({ ...pilihan, [jenis]: id })}
              trekMic={trekMic}
              muatUlang={muatUlang}
            />
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
