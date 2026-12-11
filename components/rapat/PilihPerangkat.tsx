'use client';

/**
 * Pilihan mikrofon, kamera, dan speaker + meter mic + tes speaker (ADR-084). Dipakai lobi pra-gabung dan dialog
 * Pengaturan perangkat. Test id: rapat-pilih-perangkat.
 */
import { Volume2 } from 'lucide-react';
import { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

import { bisaPilihSpeaker, labelPerangkat, putarNadaUji, useDaftarPerangkat, useLevelSuara } from './perangkat';
import type { PilihanPerangkat } from './useMediaRapat';

export function MeterSuara({ trek, label = 'Level mikrofon' }: { trek: MediaStreamTrack | null; label?: string }) {
  const level = useLevelSuara(trek);
  const ruas = 12;
  const nyala = Math.round(level * ruas);
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)} className="flex h-2 gap-[3px]">
      {Array.from({ length: ruas }, (_, i) => (
        <span
          key={i}
          className={`h-full flex-1 rounded-[2px] transition-colors duration-75 motion-reduce:transition-none ${
            i < nyala ? 'bg-[var(--success)]' : 'bg-[var(--bg-muted)]'
          }`}
        />
      ))}
    </div>
  );
}

export function PilihPerangkat({
  pilihan,
  onPilih,
  trekMic,
  muatUlang = 0,
}: {
  pilihan: PilihanPerangkat;
  onPilih: (jenis: keyof PilihanPerangkat, id: string) => void;
  /** Trek mic yang sedang hidup, untuk meter. */
  trekMic: MediaStreamTrack | null;
  muatUlang?: number;
}) {
  const id = useId();
  const daftar = useDaftarPerangkat(muatUlang);
  const [nada, setNada] = useState<'diam' | 'main' | 'gagal'>('diam');
  const speaker = bisaPilihSpeaker();

  async function tes() {
    setNada('main');
    try {
      await putarNadaUji(pilihan.speaker);
      setTimeout(() => setNada('diam'), 900);
    } catch {
      setNada('gagal');
    }
  }

  const nilai = (jenis: keyof PilihanPerangkat, d: MediaDeviceInfo[]) => {
    const v = pilihan[jenis];
    return v && d.some((x) => x.deviceId === v) ? v : (d[0]?.deviceId ?? '');
  };

  return (
    <div data-testid="rapat-pilih-perangkat" className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-mic`}>Mikrofon</Label>
        <Select
          id={`${id}-mic`}
          placeholder={daftar.mic.length ? null : 'Tidak ada mikrofon terdeteksi'}
          value={nilai('mic', daftar.mic)}
          disabled={!daftar.mic.length}
          onChange={(e) => onPilih('mic', e.target.value)}
        >
          {daftar.mic.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {labelPerangkat(d, i, 'Mikrofon')}
            </option>
          ))}
        </Select>
        {trekMic ? (
          <div className="space-y-1 pt-1">
            <MeterSuara trek={trekMic} />
            <p className="text-[12px] text-secondary">Bicaralah — bilah hijau bergerak bila mikrofon menangkap suara.</p>
          </div>
        ) : (
          <p className="text-[12px] text-secondary">Nyalakan mikrofon untuk menguji suara Anda.</p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${id}-kamera`}>Kamera</Label>
        <Select
          id={`${id}-kamera`}
          placeholder={daftar.kamera.length ? null : 'Tidak ada kamera terdeteksi'}
          value={nilai('kamera', daftar.kamera)}
          disabled={!daftar.kamera.length}
          onChange={(e) => onPilih('kamera', e.target.value)}
        >
          {daftar.kamera.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {labelPerangkat(d, i, 'Kamera')}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${id}-speaker`}>Speaker</Label>
        <div className="flex gap-2">
          {speaker && daftar.speaker.length > 0 ? (
            <div className="min-w-0 flex-1">
              <Select
                id={`${id}-speaker`}
                placeholder={null}
                value={nilai('speaker', daftar.speaker)}
                onChange={(e) => onPilih('speaker', e.target.value)}
              >
                {daftar.speaker.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {labelPerangkat(d, i, 'Speaker')}
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <p id={`${id}-speaker`} className="min-w-0 flex-1 self-center text-[13px] text-secondary">
              Mengikuti speaker sistem
            </p>
          )}
          <Button variant="secondary" onClick={() => void tes()} disabled={nada === 'main'}>
            <Volume2 className="size-4" aria-hidden="true" />
            {nada === 'main' ? 'Memutar…' : 'Tes speaker'}
          </Button>
        </div>
        <p role="status" className="text-[12px] text-secondary">
          {nada === 'gagal' ? 'Nada uji tidak bisa diputar. Periksa volume dan speaker sistem.' : 'Anda akan mendengar dua nada pendek.'}
        </p>
      </div>
    </div>
  );
}
