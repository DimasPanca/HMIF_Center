'use client';

/**
 * Bilah kontrol ruang rapat (ADR-084): mic, kamera, bagi layar, tangan, reaksi, salin tautan, keluar; host menambah
 * voting, catat, dan akhiri. Test id: rapat-kontrol.
 */
import { Hand, Link2, LogOut, Mic, MicOff, MonitorUp, NotebookPen, PhoneOff, Smile, Video, VideoOff, Vote } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { REAKSI } from '@/lib/rapat/skema';

export interface KeadaanKontrol {
  mic: boolean;
  kamera: boolean;
  layar: boolean;
  tangan: boolean;
  catat: boolean;
  host: boolean;
}

export function BilahKontrol({
  k,
  onMic,
  onKamera,
  onLayar,
  onTangan,
  onReaksi,
  onVoting,
  onCatat,
  onSalin,
  onKeluar,
  onAkhiri,
}: {
  k: KeadaanKontrol;
  onMic: () => void;
  onKamera: () => void;
  onLayar: () => void;
  onTangan: () => void;
  onReaksi: (emoji: (typeof REAKSI)[number]) => void;
  onVoting: () => void;
  onCatat: () => void;
  onSalin: () => void;
  onKeluar: () => void;
  onAkhiri: () => void;
}) {
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [reaksi, setReaksi] = useState(false);

  return (
    <div
      data-testid="rapat-kontrol"
      role="toolbar"
      aria-label="Kontrol rapat"
      className="flex flex-wrap items-center justify-center gap-1.5 rounded-[12px] border border-default bg-panel p-2"
    >
      <Button variant={k.mic ? 'secondary' : 'outline'} size="icon" aria-label={k.mic ? 'Matikan mikrofon' : 'Nyalakan mikrofon'} aria-pressed={k.mic} onClick={onMic}>
        {k.mic ? <Mic className="size-4" aria-hidden="true" /> : <MicOff className="size-4" aria-hidden="true" />}
      </Button>
      <Button variant={k.kamera ? 'secondary' : 'outline'} size="icon" aria-label={k.kamera ? 'Matikan kamera' : 'Nyalakan kamera'} aria-pressed={k.kamera} onClick={onKamera}>
        {k.kamera ? <Video className="size-4" aria-hidden="true" /> : <VideoOff className="size-4" aria-hidden="true" />}
      </Button>
      <Button variant={k.layar ? 'primary' : 'outline'} size="icon" aria-label={k.layar ? 'Berhenti berbagi layar' : 'Bagi layar'} aria-pressed={k.layar} onClick={onLayar}>
        <MonitorUp className="size-4" aria-hidden="true" />
      </Button>
      <Button variant={k.tangan ? 'primary' : 'outline'} size="sm" aria-pressed={k.tangan} onClick={onTangan}>
        <Hand className="size-4" aria-hidden="true" />
        {k.tangan ? 'Turunkan tangan' : 'Angkat tangan'}
      </Button>
      <Popover open={reaksi} onOpenChange={setReaksi}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Reaksi">
            <Smile className="size-4" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="flex w-auto gap-1 p-1.5">
          {REAKSI.map((e) => (
            <Button
              key={e}
              variant="ghost"
              size="icon"
              aria-label={`Reaksi ${e}`}
              onClick={() => {
                onReaksi(e);
                setReaksi(false);
              }}
            >
              <span className="text-lg" aria-hidden="true">
                {e}
              </span>
            </Button>
          ))}
        </PopoverContent>
      </Popover>
      {k.host && (
        <>
          <Button variant="outline" size="sm" onClick={onVoting}>
            <Vote className="size-4" aria-hidden="true" />
            Voting
          </Button>
          <Button variant={k.catat ? 'primary' : 'outline'} size="sm" aria-pressed={k.catat} onClick={onCatat}>
            <NotebookPen className="size-4" aria-hidden="true" />
            {k.catat ? 'Berhenti catat' : 'Mulai catat'}
          </Button>
        </>
      )}
      <Button variant="outline" size="sm" onClick={onSalin}>
        <Link2 className="size-4" aria-hidden="true" />
        Salin tautan
      </Button>
      <Button variant="outline" size="sm" onClick={onKeluar}>
        <LogOut className="size-4" aria-hidden="true" />
        Keluar
      </Button>
      {k.host && (
        <>
          <Button variant="danger" size="sm" onClick={() => setKonfirmasi(true)}>
            <PhoneOff className="size-4" aria-hidden="true" />
            Akhiri
          </Button>
          <ConfirmDialog
            open={konfirmasi}
            onOpenChange={setKonfirmasi}
            level="simple"
            title="Akhiri rapat untuk semua?"
            description="Semua peserta dikeluarkan dan rapat tidak bisa dibuka lagi. Bila pencatatan pernah aktif, draf notulensi disiapkan."
            confirmLabel="Akhiri rapat"
            confirmVariant="danger"
            onConfirm={() => {
              setKonfirmasi(false);
              onAkhiri();
            }}
          />
        </>
      )}
    </div>
  );
}
