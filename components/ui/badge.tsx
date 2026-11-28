import * as React from 'react';
import { cva } from 'class-variance-authority';

import { cn } from '@/lib/utils';

/**
 * Dua tampilan:
 * - `soft` (bawaan): latar warna lembut, untuk label kategori dan hitungan.
 * - `outline`: garis tipis berbentuk pil dengan ikon berwarna di depan, seperti kolom Status pada
 *   blok shadcn `dashboard-01`. Dipakai `StatusPill` di semua modul (REFERENSI_DESAIN_V3 §A3).
 *   Warna hanya di ikon; teksnya tetap terbaca tanpa warna.
 */
const badgeVariants = cva(
  'inline-flex max-w-full shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap leading-none font-medium [&_[data-slot=badge-icon]]:shrink-0',
  {
    variants: {
      variant: {
        soft: 'h-[20px] rounded-[4px] px-[8px] text-[11px] tracking-[0.02em] text-[var(--text-primary)] [&_[data-slot=badge-icon]]:size-3',
        outline:
          'h-[22px] rounded-full border border-default bg-transparent pr-2 pl-1.5 text-[12px] text-secondary [&_[data-slot=badge-icon]]:size-3.5',
      },
      tone: {
        neutral: '[&_[data-slot=badge-icon]]:text-[var(--neutral)]',
        warning: '[&_[data-slot=badge-icon]]:text-[var(--warning)]',
        success: '[&_[data-slot=badge-icon]]:text-[var(--success)]',
        info: '[&_[data-slot=badge-icon]]:text-[var(--info)]',
        danger: '[&_[data-slot=badge-icon]]:text-[var(--danger)]',
        primary: '[&_[data-slot=badge-icon]]:text-[var(--primary)]',
      },
    },
    compoundVariants: [
      { variant: 'soft', tone: 'neutral', class: 'bg-[var(--neutral-subtle)]' },
      { variant: 'soft', tone: 'warning', class: 'bg-[var(--warning-subtle)]' },
      { variant: 'soft', tone: 'success', class: 'bg-[var(--success-subtle)]' },
      { variant: 'soft', tone: 'info', class: 'bg-[var(--info-subtle)]' },
      { variant: 'soft', tone: 'danger', class: 'bg-[var(--danger-subtle)]' },
      { variant: 'soft', tone: 'primary', class: 'bg-[var(--primary-subtle)]' },
    ],
    defaultVariants: {
      variant: 'soft',
      tone: 'neutral',
    },
  },
);

type BadgeTone = 'neutral' | 'warning' | 'success' | 'info' | 'danger' | 'primary';
type BadgeVariant = 'soft' | 'outline';

type BadgeProps = React.ComponentProps<'span'> & {
  tone?: BadgeTone;
  variant?: BadgeVariant;
};

function Badge({ className, tone = 'neutral', variant = 'soft', ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      data-tone={tone}
      data-variant={variant}
      className={cn(badgeVariants({ tone, variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
export type { BadgeProps, BadgeTone, BadgeVariant };
