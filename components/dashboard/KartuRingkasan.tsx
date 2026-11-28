import Link from 'next/link';
import {
  ArrowUpRight,
  CircleAlert,
  CircleCheck,
  CircleDot,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';

import { Badge, type BadgeTone } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatRupiah } from '@/lib/utils/format-rupiah';

import { Tulang } from './Tulang';
import type { NadaRingkasan, RingkasanBeranda } from './types';

const NADA: Record<NadaRingkasan, { tone: BadgeTone; ikon: LucideIcon }> = {
  netral: { tone: 'neutral', ikon: CircleDot },
  baik: { tone: 'success', ikon: CircleCheck },
  perhatian: { tone: 'warning', ikon: TriangleAlert },
  bahaya: { tone: 'danger', ikon: CircleAlert },
};

function teksNilai(k: RingkasanBeranda): string {
  if (typeof k.nilai === 'string') return k.nilai;
  if (k.format === 'rupiah') return formatRupiah(k.nilai);
  if (k.format === 'persen') return `${k.nilai.toLocaleString('id-ID')}%`;
  return k.nilai.toLocaleString('id-ID');
}

const KISI = 'grid grid-cols-2 gap-3 px-4 sm:gap-4 lg:px-6 @5xl/main:grid-cols-4';

/**
 * Kartu ringkasan Beranda: `SectionCards` pada blok shadcn `dashboard-01`, diisi angka asli per
 * peran (ADR-065). Lencana menyatakan keadaan sekarang, selalu dengan ikon dan teks.
 */
export function KartuRingkasan({ kartu }: { kartu: readonly RingkasanBeranda[] }) {
  if (kartu.length === 0) return null;
  return (
    <section aria-label="Ringkasan" data-testid="beranda-ringkasan" className={KISI}>
      {kartu.map((k) => {
        const nada = k.lencana ? NADA[k.lencana.nada] : null;
        const Ikon = nada?.ikon;
        const panjang = teksNilai(k).length > 12;
        return (
          <article
            key={k.kunci}
            data-slot="card"
            data-testid={`ringkasan-${k.kunci}`}
            className={cn(
              // Gradien 5% warna primer + bayangan tipis: ciri SectionCards (ADR-065 §4).
              '@container/card group/kartu relative flex flex-col justify-between gap-3 rounded-xl @[220px]/card:gap-5 border border-default bg-linear-to-t from-primary/5 to-[var(--bg-panel)] py-4 shadow-xs dark:bg-none dark:bg-panel',
              k.href &&
                'transition-[border-color] duration-fast focus-within:border-strong hover:border-strong motion-reduce:transition-none',
            )}
          >
            <div className="flex flex-col gap-1.5 px-4">
              <p className="line-clamp-2 text-[13px] leading-5 text-secondary @[220px]/card:line-clamp-1">
                {k.href ? (
                  // Seluruh kartu dapat diklik, tetapi nama tautannya tetap labelnya saja.
                  <Link
                    href={k.href}
                    className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-[var(--border-focus)]"
                  >
                    {k.label}
                  </Link>
                ) : (
                  k.label
                )}
              </p>
              {/* Lencana sebaris dengan angka, supaya label selalu satu baris dan kartu sama tinggi. */}
              <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p
                  className={cn(
                    'font-semibold text-primary tabular-nums',
                    panjang
                      ? 'text-[22px] leading-8 @[280px]/card:text-2xl'
                      : 'text-2xl @[250px]/card:text-3xl',
                  )}
                >
                  {teksNilai(k)}
                </p>
                {k.lencana && nada && Ikon ? (
                  <Badge variant="outline" tone={nada.tone} className="bg-panel">
                    <Ikon data-slot="badge-icon" aria-hidden="true" />
                    {k.lencana.teks}
                  </Badge>
                ) : null}
              </div>
            </div>
            <div className="flex flex-col gap-1 px-4 text-[13px] leading-5">
              <p className="flex items-center gap-1.5 font-medium text-primary">
                <span className="line-clamp-2 @[220px]/card:line-clamp-1">{k.sorotan}</span>
                {k.href ? (
                  <ArrowUpRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-tertiary transition-colors duration-fast group-hover/kartu:text-[var(--primary)] motion-reduce:transition-none"
                  />
                ) : null}
              </p>
              <p className="line-clamp-1 text-tertiary max-[420px]:hidden">{k.keterangan}</p>
            </div>
          </article>
        );
      })}
    </section>
  );
}

export function KartuRingkasanSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat ringkasan" className={KISI}>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex flex-col gap-5 rounded-xl border border-default bg-panel p-4">
          <div className="space-y-3">
            <Tulang className="h-4 w-32" />
            <Tulang className="h-8 w-20" />
          </div>
          <div className="space-y-2">
            <Tulang className="h-4 w-40" />
            <Tulang className="h-4 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}
