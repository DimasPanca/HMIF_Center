'use client';

/**
 * Pilihan perangkat sebelum masuk rapat (ADR-084): mic dan kamera mati secara bawaan. Izin peramban baru diminta saat
 * perangkat dinyalakan, supaya peserta yang hanya mendengar tidak diganggu permintaan izin.
 */
import { Mic, Video } from 'lucide-react';
import { useId } from 'react';

import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

export function PratinjauPerangkat({
  nilai,
  onUbah,
}: {
  nilai: { mic: boolean; kamera: boolean };
  onUbah: (n: { mic: boolean; kamera: boolean }) => void;
}) {
  const id = useId();
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-[13px] text-secondary">Saat masuk</legend>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-mic`} checked={nilai.mic} onChange={(e) => onUbah({ ...nilai, mic: e.target.checked })} />
        <Label htmlFor={`${id}-mic`} className="flex items-center gap-1.5 font-normal">
          <Mic className="size-4" aria-hidden="true" />
          Nyalakan mikrofon
        </Label>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-kamera`} checked={nilai.kamera} onChange={(e) => onUbah({ ...nilai, kamera: e.target.checked })} />
        <Label htmlFor={`${id}-kamera`} className="flex items-center gap-1.5 font-normal">
          <Video className="size-4" aria-hidden="true" />
          Nyalakan kamera
        </Label>
      </div>
    </fieldset>
  );
}
