'use client';

/**
 * Indikator kualitas koneksi Rapat Daring (ADR-084): satu chip di bilah atas, warna + teks (tidak warna saja), dengan
 * rincian RTT, paket hilang, dan jalur (langsung atau lewat relay TURN). Test id: rapat-koneksi.
 */
import { Loader2, SignalHigh, SignalLow, SignalMedium, WifiOff } from 'lucide-react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import type { InfoKoneksi } from './useMediaRapat';

type Tampil = { label: string; warna: string; Ikon: typeof SignalHigh; putar?: boolean };

function tampilan(k: InfoKoneksi, sinyalPutus: boolean): Tampil {
  if (sinyalPutus) return { label: 'Terputus', warna: 'text-[var(--danger)]', Ikon: WifiOff };
  switch (k.status) {
    case 'gagal':
      return { label: 'Media terputus', warna: 'text-[var(--danger)]', Ikon: WifiOff };
    case 'menyambung-ulang':
      return { label: 'Menyambung ulang', warna: 'text-[var(--warning)]', Ikon: Loader2, putar: true };
    case 'menghubungkan':
      return { label: 'Menghubungkan', warna: 'text-secondary', Ikon: Loader2, putar: true };
    case 'tersendat':
      return { label: 'Tidak stabil', warna: 'text-[var(--warning)]', Ikon: SignalLow };
    case 'diam':
      return { label: 'Siap', warna: 'text-secondary', Ikon: SignalHigh };
    case 'tersambung':
      if (k.kualitas === 'buruk') return { label: 'Koneksi lemah', warna: 'text-[var(--danger)]', Ikon: SignalLow };
      if (k.kualitas === 'sedang') return { label: 'Koneksi sedang', warna: 'text-[var(--warning)]', Ikon: SignalMedium };
      return { label: 'Koneksi baik', warna: 'text-[var(--success)]', Ikon: SignalHigh };
  }
}

const angka = (n: number | null, satuan: string) => (n === null ? '–' : `${Math.round(n)} ${satuan}`);

export function IndikatorKoneksi({ koneksi, sinyalPutus, palsu }: { koneksi: InfoKoneksi; sinyalPutus: boolean; palsu: boolean }) {
  const t = tampilan(koneksi, sinyalPutus);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="rapat-koneksi"
          data-status={sinyalPutus ? 'terputus' : koneksi.status}
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-default bg-panel px-2.5 text-[12px] font-medium text-primary outline-none hover:bg-subtle focus-visible:ring-3 focus-visible:ring-[var(--border-focus)]"
        >
          <t.Ikon className={`size-3.5 ${t.warna} ${t.putar ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
          <span>{t.label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-2 p-3 text-[13px]">
        <p className="font-medium">Koneksi video &amp; suara</p>
        {palsu ? (
          <p className="text-secondary">Mode uji: tidak ada media sungguhan.</p>
        ) : koneksi.status === 'diam' ? (
          <p className="text-secondary">Belum ada video atau suara yang dikirim/diterima. Koneksi dibuat saat dibutuhkan.</p>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
            <dt className="text-secondary">Jeda (RTT)</dt>
            <dd>{angka(koneksi.rttMs, 'ms')}</dd>
            <dt className="text-secondary">Paket hilang</dt>
            <dd>{koneksi.hilangPersen === null ? '–' : `${koneksi.hilangPersen.toFixed(1)}%`}</dd>
            <dt className="text-secondary">Jalur</dt>
            <dd>{koneksi.jalur === 'relay' ? 'Lewat relay (TURN)' : koneksi.jalur === 'langsung' ? 'Langsung' : '–'}</dd>
          </dl>
        )}
        <p className="text-[12px] text-secondary">
          Bila koneksi lemah: matikan kamera, dekatkan diri ke Wi-Fi, atau tutup aplikasi lain yang memakai internet. Koneksi
          yang putus disambungkan ulang otomatis.
        </p>
      </PopoverContent>
    </Popover>
  );
}
