'use client';

/**
 * Pemilih tanggal lalu jam mulai untuk peminjaman ruangan (REFERENSI_DESAIN_V3 §B11): kalender
 * shadcn di kiri, daftar jam di kanan, mengikuti snippet pilihan pemilik. Format 24 jam.
 *
 * Jam yang sudah terpakai di ruangan dan tanggal terpilih DITANDAI, bukan dimatikan: bentrok hanya
 * diperingatkan, keputusan akhir di Dekanat (T-108). Kolom tanggal dan jam di bawahnya tetap ada,
 * jadi komponen ini pelengkap: keduanya selalu menunjukkan nilai yang sama.
 */

import * as React from 'react';
import { id as lokalId } from 'date-fns/locale';

import { Calendar } from '@/components/ui/calendar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';

export interface SlotTerpakai {
  /** `HH:MM` */
  mulai: string;
  /** `HH:MM`; null = "s.d. selesai" (dianggap sampai akhir hari). */
  selesai: string | null;
  kegiatan: string;
}

const JAM_AWAL = 7;
const JAM_AKHIR = 21;

/** 07:00 sampai 21:00, tiap 30 menit. */
export const SLOT_JAM: readonly string[] = Array.from(
  { length: (JAM_AKHIR - JAM_AWAL) * 2 + 1 },
  (_, i) => {
    const menit = JAM_AWAL * 60 + i * 30;
    return `${String(Math.floor(menit / 60)).padStart(2, '0')}:${String(menit % 60).padStart(2, '0')}`;
  },
);

/** Kegiatan yang memakai slot `jam`, atau null. */
export function pemakaiSlot(jam: string, terpakai: readonly SlotTerpakai[]): SlotTerpakai | null {
  return terpakai.find((t) => jam >= t.mulai && (t.selesai === null || jam < t.selesai)) ?? null;
}

const keIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function dariIso(iso: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

export function PemilihTanggalJam({
  tanggal,
  jam,
  terpakai,
  onTanggal,
  onJam,
}: {
  /** `YYYY-MM-DD` atau kosong. */
  tanggal: string;
  /** `HH:MM` atau kosong. */
  jam: string;
  terpakai: readonly SlotTerpakai[];
  onTanggal: (tanggal: string) => void;
  onJam: (jam: string) => void;
}) {
  const terpilih = dariIso(tanggal);
  const labelTanggal = terpilih
    ? new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }).format(
        terpilih,
      )
    : 'Pilih tanggal';

  return (
    <div
      data-testid="pemilih-tanggal-jam"
      className="grid overflow-hidden rounded-lg border border-default sm:grid-cols-[auto_minmax(0,1fr)]"
    >
      <Calendar
        mode="single"
        locale={lokalId}
        weekStartsOn={1}
        selected={terpilih}
        defaultMonth={terpilih}
        onSelect={(d) => {
          if (d) onTanggal(keIso(d));
        }}
        className="mx-auto bg-transparent p-3 [--cell-size:--spacing(8)]"
      />
      <div className="flex min-h-0 flex-col border-t border-default sm:border-t-0 sm:border-l">
        <p className="border-b border-default px-3 py-2 text-[12px] leading-4 font-medium text-secondary">
          Jam mulai · {labelTanggal}
        </p>
        <ScrollArea className="h-40 sm:h-[272px]">
          <div
            role="listbox"
            aria-label="Jam mulai"
            className="grid grid-cols-3 gap-1.5 p-3 sm:grid-cols-2"
          >
            {SLOT_JAM.map((slot) => {
              const pemakai = pemakaiSlot(slot, terpakai);
              const aktif = slot === jam;
              return (
                <button
                  key={slot}
                  type="button"
                  role="option"
                  aria-selected={aktif}
                  data-terpakai={pemakai ? 'true' : undefined}
                  title={pemakai ? `Sudah dipakai: ${pemakai.kegiatan}` : undefined}
                  onClick={() => onJam(slot)}
                  className={cn(
                    'relative h-8 rounded-md border text-[13px] tabular-nums transition-colors duration-fast outline-none focus-visible:ring-3 focus-visible:ring-[var(--border-focus)] motion-reduce:transition-none',
                    aktif
                      ? 'border-transparent bg-[var(--primary)] font-medium text-[var(--primary-text)]'
                      : pemakai
                        ? 'border-dashed border-[var(--warning)] bg-[var(--warning-subtle)] text-primary hover:border-solid'
                        : 'border-default bg-panel text-primary hover:bg-subtle',
                  )}
                >
                  {slot}
                  {pemakai ? (
                    <span className="sr-only">, sudah dipakai {pemakai.kegiatan}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </ScrollArea>
        {terpakai.length > 0 ? (
          <p className="border-t border-default px-3 py-2 text-[12px] leading-4 text-secondary">
            <span
              aria-hidden="true"
              className="mr-1.5 inline-block size-2.5 rounded-xs border border-dashed border-[var(--warning)] bg-[var(--warning-subtle)] align-[-1px]"
            />
            Bergaris putus: sudah ada peminjaman di ruangan ini.
          </p>
        ) : null}
      </div>
    </div>
  );
}
