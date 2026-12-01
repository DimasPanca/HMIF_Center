'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Link2 } from 'lucide-react';

import { Button } from '@/components/ui/button';

/**
 * Kartu tautan form publik yang bisa disalin dan dibagikan ke pengurus atau mahasiswa (ADR-077).
 * Alamat lengkap dibentuk dari origin situs yang sedang dibuka, jadi benar di lokal maupun produksi.
 */
export function TautanBagikan({ judul, jalur, keterangan }: { judul: string; jalur: string; keterangan: string }) {
  const [asal, setAsal] = useState('');
  const [tersalin, setTersalin] = useState(false);
  useEffect(() => setAsal(window.location.origin), []);
  const url = `${asal}${jalur}`;

  async function salin() {
    try {
      await navigator.clipboard.writeText(url);
      setTersalin(true);
      setTimeout(() => setTersalin(false), 2000);
    } catch {
      setTersalin(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-default bg-panel p-3 sm:flex-row sm:items-center">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-subtle)] text-[var(--primary)]">
        <Link2 className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-primary">{judul}</p>
        <p className="truncate text-[12px] text-tertiary">{keterangan}</p>
        <p className="mt-0.5 truncate font-mono text-[12px] text-secondary" data-testid="tautan-bagikan">
          {url}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => void salin()} disabled={!asal}>
          {tersalin ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {tersalin ? 'Tersalin' : 'Salin tautan'}
        </Button>
        <Button asChild variant="ghost" size="sm">
          <a href={jalur} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" />
            Buka
          </a>
        </Button>
      </div>
    </div>
  );
}
