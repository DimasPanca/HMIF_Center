import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface PageHeaderProps {
  /** Aksi halaman di kanan: paling banyak satu tombol primer. */
  aksi?: ReactNode;
  className?: string;
  /** Satu baris penjelasan di bawah judul. */
  deskripsi?: ReactNode;
  judul: ReactNode;
  /** Baris kecil di atas judul, mis. tautan kembali. */
  pengantar?: ReactNode;
}

/**
 * Kepala halaman seragam (REFERENSI_DESAIN_V3 §A5): judul, deskripsi satu baris, aksi di kanan.
 * Jejak halaman ada di header kerangka (`SiteHeader`), jadi tidak diulang di sini.
 */
export function PageHeader({ aksi, className, deskripsi, judul, pengantar }: PageHeaderProps) {
  return (
    <header
      data-slot="page-header"
      className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}
    >
      <div className="min-w-0">
        {pengantar ? <div className="mb-1 text-[13px] text-secondary">{pengantar}</div> : null}
        <h1 className="text-[24px] leading-8 font-semibold text-primary">{judul}</h1>
        {deskripsi ? (
          <p className="mt-1 text-[14px] leading-5 text-secondary">{deskripsi}</p>
        ) : null}
      </div>
      {aksi ? <div className="flex shrink-0 flex-wrap items-center gap-2">{aksi}</div> : null}
    </header>
  );
}
