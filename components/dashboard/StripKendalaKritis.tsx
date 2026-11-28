import Link from 'next/link';
import { ChevronRight, OctagonAlert, ShieldCheck } from 'lucide-react';

import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import type { ItemDashboard } from './types';

/**
 * Kendala kritis untuk pemantau (Ketua, Wakil, BPH, Admin). Selalu terlihat, tidak di dalam tab:
 * hal kritis tidak boleh tersembunyi, dan `PantauKendalaKritis` menyegarkannya secara langsung
 * (T-082: muncul dalam 3 detik). Saat kosong menjadi satu baris tenang.
 */
export function StripKendalaKritis({ data }: { data: readonly ItemDashboard[] }) {
  if (data.length === 0) {
    return (
      <section
        data-testid="dashboard-card-kendala-kritis"
        aria-label="Kendala kritis"
        className="mx-4 flex items-center gap-2 rounded-lg border border-dashed border-default px-3 py-2 text-[13px] text-secondary lg:mx-6"
      >
        <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-[var(--success)]" />
        Tidak ada kendala kritis yang terbuka.
      </section>
    );
  }

  return (
    <section
      data-testid="dashboard-card-kendala-kritis"
      aria-labelledby="kendala-kritis-judul"
      className="mx-4 overflow-hidden rounded-xl border border-[var(--danger)]/35 bg-panel lg:mx-6"
    >
      <div className="flex items-center gap-2 border-b border-[var(--danger)]/20 bg-[var(--danger-subtle)] px-4 py-2.5">
        <OctagonAlert aria-hidden="true" className="size-4 shrink-0 text-[var(--danger)]" />
        <h2 id="kendala-kritis-judul" className="text-[14px] leading-5 font-semibold text-primary">
          Kendala kritis
        </h2>
        <span className="rounded-full bg-[var(--danger)] px-1.5 text-[11px] leading-[18px] font-semibold text-[var(--primary-text)] tabular-nums dark:text-inverse">
          {data.length}
        </span>
        <Link
          href="/departemen/kendala"
          className="ml-auto rounded-sm text-[13px] font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Semua kendala
        </Link>
      </div>
      <ul className="divide-y divide-[var(--border-subtle)]">
        {data.map((item) => (
          <li
            key={item.id}
            className="group/baris relative flex items-center gap-3 px-4 py-2.5 transition-colors duration-fast hover:bg-subtle motion-reduce:transition-none"
          >
            <div className="min-w-0 flex-1">
              {item.href ? (
                <Link
                  href={item.href}
                  className="block truncate text-[14px] leading-5 font-medium text-primary outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-[var(--border-focus)] focus-visible:after:ring-inset"
                >
                  {item.label}
                </Link>
              ) : (
                <p className="truncate text-[14px] leading-5 font-medium text-primary">
                  {item.label}
                </p>
              )}
              <p className="truncate text-[12px] leading-4 text-tertiary">
                {[
                  item.keterangan,
                  item.tanggal ? `dilaporkan ${formatTanggalPendek(item.tanggal)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-tertiary" />
          </li>
        ))}
      </ul>
    </section>
  );
}
