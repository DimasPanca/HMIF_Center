'use client';

import { useId, useRef, useState } from 'react';
import { FileText, ImageIcon, Loader2, Upload, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatUkuran, kompresDiBrowser } from '@/lib/berkas/kompres-klien';

/**
 * Pilih berkas + kompresi di browser sebelum dikirim (ADR-077). Gambar dikecilkan ke JPEG ≤ 700 KB;
 * PDF dibatasi 1 MB. Server tetap mengompres ulang sebelum menyimpan.
 */
export function UnggahBerkas({
  label,
  keterangan,
  bolehPdf = true,
  wajib = false,
  berkas,
  onUbah,
  testId,
}: {
  label: string;
  keterangan?: string;
  bolehPdf?: boolean;
  wajib?: boolean;
  berkas: File | null;
  onUbah: (f: File | null) => void;
  testId?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [asli, setAsli] = useState<number | null>(null);

  async function pilih(f: File | undefined) {
    setGalat(null);
    if (!f) return;
    setProses(true);
    const h = await kompresDiBrowser(f, bolehPdf);
    setProses(false);
    if (input.current) input.current.value = '';
    if (!h.ok) {
      setGalat(h.pesan);
      onUbah(null);
      return;
    }
    setAsli(h.asli);
    onUbah(h.berkas);
  }

  const pdf = berkas?.type === 'application/pdf';
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[14px] font-medium text-primary">
        {label} {wajib ? null : <span className="font-normal text-tertiary">(opsional)</span>}
      </label>
      {berkas ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-default bg-subtle px-3 py-2">
          {pdf ? (
            <FileText className="size-4 shrink-0 text-secondary" aria-hidden="true" />
          ) : (
            <ImageIcon className="size-4 shrink-0 text-secondary" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-primary">{berkas.name}</span>
            <span className="block text-[12px] text-tertiary tabular-nums">
              {asli && asli !== berkas.size ? `${formatUkuran(asli)} → ${formatUkuran(berkas.size)}` : formatUkuran(berkas.size)}
            </span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Hapus ${label.toLowerCase()}`}
            onClick={() => {
              onUbah(null);
              setAsli(null);
            }}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="justify-start"
          disabled={proses}
          onClick={() => input.current?.click()}
          data-testid={testId}
        >
          {proses ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Upload aria-hidden="true" />}
          {proses ? 'Mengecilkan berkas…' : bolehPdf ? 'Pilih foto atau PDF' : 'Pilih foto'}
        </Button>
      )}
      <input
        ref={input}
        id={id}
        type="file"
        className="sr-only"
        accept={bolehPdf ? 'image/*,application/pdf' : 'image/*'}
        onChange={(e) => void pilih(e.target.files?.[0])}
      />
      <p className="text-[12px] leading-4 text-tertiary">
        {keterangan ?? (bolehPdf ? 'JPG, PNG, atau PDF (PDF maksimal 1 MB). Foto dikecilkan otomatis.' : 'JPG atau PNG. Foto dikecilkan otomatis.')}
      </p>
      {galat ? (
        <p role="alert" className="text-[13px] text-danger">
          {galat}
        </p>
      ) : null}
    </div>
  );
}
