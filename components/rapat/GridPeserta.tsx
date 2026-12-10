'use client';

/**
 * Grid ubin peserta (ADR-084): 16 per halaman. Tanpa media, ubin berisi inisial; `isiUbin` diisi lapisan media
 * (video/layar) bila ada. Test id: rapat-grid, rapat-ubin.
 */
import { ChevronLeft, ChevronRight, Hand, MicOff, MonitorUp } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { halamanVideo, nomorTangan, urutanGrid } from '@/lib/rapat/aturan';
import type { PesertaRapat } from '@/lib/rapat/skema';

const inisial = (nama: string) =>
  nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((k) => k[0]!.toUpperCase())
    .join('');

export function GridPeserta({
  peserta,
  sayaId,
  halaman,
  onHalaman,
  isiUbin,
}: {
  peserta: PesertaRapat[];
  sayaId: string;
  halaman: number;
  onHalaman: (h: number) => void;
  isiUbin?: (p: PesertaRapat) => ReactNode;
}) {
  // Urutan yang sama dipakai rencanaTarik, supaya video yang ditarik = ubin yang tampil.
  const { isi, jumlahHalaman } = halamanVideo(urutanGrid(peserta, sayaId), halaman);
  const kolom = isi.length <= 1 ? 'grid-cols-1' : isi.length <= 4 ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4';

  return (
    <div className="space-y-2">
      <ul data-testid="rapat-grid" className={`grid gap-2 ${kolom}`}>
        {isi.map((p) => {
          const no = nomorTangan(peserta, p.id);
          const media = isiUbin?.(p);
          return (
            <li
              key={p.id}
              data-testid="rapat-ubin"
              data-peserta-id={p.id}
              className="relative flex aspect-video items-center justify-center overflow-hidden rounded-[12px] border border-default bg-subtle"
            >
              {media ?? (
                <span
                  aria-hidden="true"
                  className="flex size-14 items-center justify-center rounded-full bg-muted text-lg font-semibold text-secondary"
                >
                  {inisial(p.nama)}
                </span>
              )}
              <span className="absolute bottom-2 left-2 flex max-w-[85%] items-center gap-1.5 rounded-[6px] bg-[var(--bg-panel)]/90 px-2 py-0.5 text-[13px]">
                {!p.mic && <MicOff className="size-3.5 shrink-0 text-secondary" aria-label="Mikrofon mati" />}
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
