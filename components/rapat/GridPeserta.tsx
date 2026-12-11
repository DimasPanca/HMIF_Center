'use client';

/**
 * Grid ubin peserta (ADR-084): 16 per halaman. Tanpa media, ubin berisi inisial; `isiUbin` diisi lapisan media
 * (video/layar) bila ada. Peserta yang sedang berbicara diberi cincin aksen; yang berbagi layar memenuhi lebar panggung.
 * Test id: rapat-grid, rapat-ubin.
 */
import { ChevronLeft, ChevronRight, Hand, MicOff, MonitorUp } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { halamanVideo, nomorTangan, urutanGrid } from '@/lib/rapat/aturan';
import type { PesertaRapat } from '@/lib/rapat/skema';

export const inisial = (nama: string) =>
  nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((k) => k[0]!.toUpperCase())
    .join('');

function kolom(n: number): string {
  if (n <= 1) return 'grid-cols-1';
  if (n === 2) return 'grid-cols-1 sm:grid-cols-2';
  if (n <= 4) return 'grid-cols-2';
  if (n <= 9) return 'grid-cols-2 md:grid-cols-3';
  return 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4';
}

export function GridPeserta({
  peserta,
  sayaId,
  halaman,
  onHalaman,
  isiUbin,
  bicara,
}: {
  peserta: PesertaRapat[];
  sayaId: string;
  halaman: number;
  onHalaman: (h: number) => void;
  isiUbin?: (p: PesertaRapat) => ReactNode;
  /** Id peserta yang sedang berbicara. */
  bicara?: Set<string>;
}) {
  // Urutan yang sama dipakai rencanaTarik, supaya video yang ditarik = ubin yang tampil.
  const { isi, jumlahHalaman } = halamanVideo(urutanGrid(peserta, sayaId), halaman);
  const adaLayar = isi[0]?.layar === true;
  const sisa = adaLayar ? isi.length - 1 : isi.length;

  return (
    <div className="space-y-2">
      <ul data-testid="rapat-grid" className={`grid gap-2 ${adaLayar ? 'grid-cols-2 md:grid-cols-4 xl:grid-cols-6' : kolom(sisa)}`}>
        {isi.map((p, i) => {
          const no = nomorTangan(peserta, p.id);
          const media = isiUbin?.(p);
          const sorot = adaLayar && i === 0;
          const sedangBicara = bicara?.has(p.id) === true && p.mic;
          return (
            <li
              key={p.id}
              data-testid="rapat-ubin"
              data-peserta-id={p.id}
              data-bicara={sedangBicara ? '' : undefined}
              className={`relative flex aspect-video items-center justify-center overflow-hidden rounded-[12px] border bg-[var(--bg-inset)] transition-[border-color,box-shadow] duration-fast motion-reduce:transition-none ${
                sorot ? 'col-span-full' : ''
              } ${sedangBicara ? 'border-[var(--primary)] shadow-[0_0_0_2px_var(--primary)]' : 'border-default'}`}
            >
              {media ?? (
                <span
                  aria-hidden="true"
                  className={`flex items-center justify-center rounded-full bg-[var(--bg-muted)] font-semibold text-secondary ${
                    isi.length > 4 ? 'size-12 text-base' : 'size-16 text-xl'
                  }`}
                >
                  {inisial(p.nama)}
                </span>
              )}
              <span className="absolute bottom-2 left-2 flex max-w-[85%] items-center gap-1.5 rounded-[6px] bg-[var(--bg-panel)]/90 px-2 py-0.5 text-[12px] font-medium sm:text-[13px]">
                {!p.mic && <MicOff className="size-3.5 shrink-0 text-[var(--danger)]" aria-label="Mikrofon mati" />}
                {p.layar && <MonitorUp className="size-3.5 shrink-0 text-secondary" aria-label="Berbagi layar" />}
                <span className="truncate">
                  {p.nama}
                  {p.id === sayaId ? ' (Anda)' : ''}
                </span>
              </span>
              {no !== null && (
                <span className="absolute right-2 top-2 flex items-center gap-1 rounded-[6px] bg-[var(--bg-panel)]/90 px-2 py-0.5 text-[13px] tabular-nums">
                  <Hand className="size-3.5" aria-hidden="true" />
                  {no}
                  <span className="sr-only">angkat tangan urutan {no}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {jumlahHalaman > 1 && (
        <div className="flex items-center justify-center gap-2 text-[13px] text-secondary tabular-nums">
          <Button variant="ghost" size="icon-sm" aria-label="Halaman sebelumnya" disabled={halaman <= 1} onClick={() => onHalaman(halaman - 1)}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          {Math.min(halaman, jumlahHalaman)} / {jumlahHalaman}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Halaman berikutnya"
            disabled={halaman >= jumlahHalaman}
            onClick={() => onHalaman(halaman + 1)}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}
