'use client';

/**
 * Kartu klarifikasi Dhana agent (ADR-080): sebelum membuat sesuatu, Dhana bisa bertanya 1-4 hal.
 * Jawaban dikirim kembali sebagai pesan pengguna berformat "Jawaban:\n- <tanya>: <jawaban>".
 *
 * Test id: dhana-kartu-tanya, dhana-tanya-<id>, dhana-tanya-kirim, dhana-tanya-lewati.
 */

import { useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import type { ButirTanya } from '@/lib/dhana/agent/amplop';

const MAKS_JAWABAN = 1400;

type Isian = { pilih: string[]; lainnya: string; teks: string };

/** Satukan jawaban kartu menjadi satu pesan pengguna. */
export function teksJawaban(butir: ButirTanya[], isian: Record<string, Isian>): string {
  const baris = butir.map((b) => {
    const s = isian[b.id];
    const nilai = b.tipe === 'teks' ? (s?.teks ?? '').trim() : [...(s?.pilih ?? []), (s?.lainnya ?? '').trim()].filter(Boolean).join(', ');
    return `- ${b.tanya}: ${nilai || '(terserah)'}`;
  });
  return `Jawaban:\n${baris.join('\n')}`.slice(0, MAKS_JAWABAN);
}

export function KartuPertanyaan({
  pengantar,
  butir,
  nonaktif,
  onKirim,
}: {
  pengantar: string;
  butir: ButirTanya[];
  nonaktif: boolean;
  onKirim: (teks: string) => void;
}) {
  const id = useId();
  const [isian, setIsian] = useState<Record<string, Isian>>(() => Object.fromEntries(butir.map((b) => [b.id, { pilih: [], lainnya: '', teks: '' }])));
  const [terkirim, setTerkirim] = useState(false);
  const mati = nonaktif || terkirim;

  const ubah = (bid: string, f: (s: Isian) => Isian) => setIsian((s) => ({ ...s, [bid]: f(s[bid] ?? { pilih: [], lainnya: '', teks: '' }) }));
  const kirim = (teks: string) => {
    setTerkirim(true);
    onKirim(teks);
  };

  return (
    <form
      data-testid="dhana-kartu-tanya"
      className="space-y-3 rounded-xl border border-default bg-subtle p-3"
      onSubmit={(e) => {
        e.preventDefault();
        kirim(teksJawaban(butir, isian));
      }}
    >
      {pengantar ? <p className="text-[14px] leading-6 text-primary">{pengantar}</p> : null}
      {butir.map((b, i) => {
        const s = isian[b.id];
        const nama = `${id}-${b.id}`;
        return (
          <fieldset key={b.id} data-testid={`dhana-tanya-${b.id}`} disabled={mati} className="space-y-1.5">
            <legend className="mb-1 text-[13px] font-semibold text-primary">
              {i + 1}. {b.tanya}
            </legend>
            {b.tipe === 'teks' ? (
              <input
                aria-label={b.tanya}
                value={s?.teks ?? ''}
                maxLength={300}
                onChange={(e) => ubah(b.id, (x) => ({ ...x, teks: e.target.value }))}
                className="h-9 w-full rounded-lg border border-default bg-panel px-3 text-[14px] text-primary outline-none focus:border-[var(--border-focus)]"
              />
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {b.opsi.map((o) => {
                  const aktif = s?.pilih.includes(o) ?? false;
                  return (
                    <label
                      key={o}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-default bg-panel px-2.5 py-1 text-[13px] text-primary has-[:checked]:border-[var(--primary)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--border-focus)]"
                    >
                      <input
                        type={b.tipe === 'satu' ? 'radio' : 'checkbox'}
                        name={nama}
                        checked={aktif}
                        onChange={() =>
                          ubah(b.id, (x) => ({
                            ...x,
                            pilih: b.tipe === 'satu' ? [o] : aktif ? x.pilih.filter((y) => y !== o) : [...x.pilih, o],
                          }))
                        }
                        className="accent-[var(--primary)]"
                      />
                      {o}
                    </label>
                  );
                })}
              </div>
            )}
            {b.tipe !== 'teks' && (b.boleh_lainnya || b.opsi.length === 0) ? (
              <input
                aria-label={`${b.tanya} (jawaban lain)`}
                placeholder="Jawaban lain…"
                value={s?.lainnya ?? ''}
                maxLength={200}
                onChange={(e) => ubah(b.id, (x) => ({ ...x, lainnya: e.target.value, pilih: b.tipe === 'satu' && e.target.value ? [] : x.pilih }))}
                className="h-8 w-full rounded-lg border border-default bg-panel px-3 text-[13px] text-primary outline-none placeholder:text-tertiary focus:border-[var(--border-focus)]"
              />
            ) : null}
          </fieldset>
        );
      })}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" disabled={mati} data-testid="dhana-tanya-lewati" onClick={() => kirim('Jawaban: terserah kamu, pakai perkiraan terbaikmu.')}>
          Lewati
        </Button>
        <Button type="submit" size="sm" disabled={mati} data-testid="dhana-tanya-kirim">
          {terkirim ? 'Terkirim' : 'Kirim jawaban'}
        </Button>
      </div>
    </form>
  );
}
