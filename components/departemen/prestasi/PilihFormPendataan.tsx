import Link from 'next/link';

import { cn } from '@/lib/utils';

/** Dua form pendataan HMIF dalam satu tautan bersama (ADR-077): minat & bakat, dan prestasi. */
export function PilihFormPendataan({ aktif }: { aktif: 'bakat' | 'prestasi' }) {
  return (
    <nav aria-label="Pilih form pendataan" className="mb-4 grid grid-cols-2 rounded-lg border border-default bg-panel p-1">
      {(
        [
          ['bakat', '/bakat', 'Minat dan bakat'],
          ['prestasi', '/prestasi', 'Prestasi'],
        ] as const
      ).map(([kunci, href, label]) => (
        <Link
          key={kunci}
          href={href}
          aria-current={aktif === kunci ? 'page' : undefined}
          className={cn(
            'rounded-md px-3 py-1.5 text-center text-[14px] font-medium transition-colors duration-fast motion-reduce:transition-none',
            aktif === kunci ? 'bg-[var(--primary)] text-[var(--primary-text)]' : 'text-secondary hover:bg-subtle hover:text-primary',
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
