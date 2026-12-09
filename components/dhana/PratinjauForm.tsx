'use client';

/**
 * Pratinjau draf form dari Dhana (ADR-080): judul, deskripsi, kategori, akses, dan daftar
 * pertanyaan yang bisa diubah judulnya, ditandai wajib, atau dihapus sebelum dikonfirmasi.
 * Pengaturan lain (bagian, logika lompat, kuota) diatur di editor form setelah dibuat.
 */

import { Trash2 } from 'lucide-react';

import { INFO_KATEGORI, INFO_TIPE, KATEGORI, type Kategori, type Tipe } from '@/lib/form/skema';

type Pertanyaan = { id: string; tipe: Tipe; judul: string; wajib?: boolean; opsi?: { pilihan?: { label: string }[] } };
type Bagian = { id: string; judul?: string; pertanyaan: Pertanyaan[] };
export type IsiForm = { kategori: Kategori; judul: string; deskripsi?: string; akses?: 'PUBLIK' | 'INTERNAL'; struktur: { bagian: Bagian[] } };

const kelasInput =
  'w-full rounded-lg border border-default bg-panel px-3 text-[14px] text-primary outline-none focus:border-[var(--border-focus)] disabled:opacity-60';

export function PratinjauForm({ isi, onUbah, nonaktif }: { isi: IsiForm; onUbah: (isi: IsiForm) => void; nonaktif: boolean }) {
  const ubahPertanyaan = (bi: number, pi: number, f: (p: Pertanyaan) => Pertanyaan | null) =>
    onUbah({
      ...isi,
      struktur: {
        bagian: isi.struktur.bagian.map((b, i) =>
          i !== bi ? b : { ...b, pertanyaan: b.pertanyaan.flatMap((p, j) => (j !== pi ? [p] : (f(p) ?? []) as Pertanyaan[])) },
        ),
      },
    });
  const jumlah = isi.struktur.bagian.reduce((n, b) => n + b.pertanyaan.length, 0);

  return (
    <div className="space-y-3">
      <label className="block space-y-1">
        <span className="text-[12px] font-medium text-secondary">Judul form</span>
        <input
          data-testid="dhana-draf-medan-judul"
          value={isi.judul}
          maxLength={200}
          disabled={nonaktif}
          onChange={(e) => onUbah({ ...isi, judul: e.target.value })}
          className={`${kelasInput} h-9`}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-[12px] font-medium text-secondary">Deskripsi</span>
        <textarea
          data-testid="dhana-draf-medan-deskripsi"
          value={isi.deskripsi ?? ''}
          rows={2}
          maxLength={5000}
          disabled={nonaktif}
          onChange={(e) => onUbah({ ...isi, deskripsi: e.target.value })}
          className={`${kelasInput} resize-y py-2 leading-5`}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-[12px] font-medium text-secondary">Kategori</span>
          <select
            data-testid="dhana-draf-medan-kategori"
            value={isi.kategori}
            disabled={nonaktif}
            onChange={(e) => onUbah({ ...isi, kategori: e.target.value as Kategori })}
            className={`${kelasInput} h-9`}
          >
            {KATEGORI.map((k) => (
              <option key={k} value={k}>
                {INFO_KATEGORI[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-[12px] font-medium text-secondary">Siapa yang mengisi</span>
          <select
            data-testid="dhana-draf-medan-akses"
            value={isi.akses ?? 'INTERNAL'}
            disabled={nonaktif}
            onChange={(e) => onUbah({ ...isi, akses: e.target.value as 'PUBLIK' | 'INTERNAL' })}
            className={`${kelasInput} h-9`}
          >
            <option value="INTERNAL">Internal (harus masuk)</option>
            <option value="PUBLIK">Publik (siapa pun)</option>
          </select>
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-[12px] font-medium text-secondary tabular-nums">{jumlah} pertanyaan</p>
        {isi.struktur.bagian.map((b, bi) => (
          <div key={b.id} className="space-y-1.5">
            {isi.struktur.bagian.length > 1 ? <p className="text-[12px] font-semibold text-primary">{b.judul || `Bagian ${bi + 1}`}</p> : null}
            <ol className="space-y-1.5">
              {b.pertanyaan.map((p, pi) => (
                <li key={p.id} data-testid="dhana-draf-pertanyaan" className="rounded-lg border border-default bg-panel p-2">
                  <div className="flex items-start gap-2">
                    <input
                      aria-label={`Pertanyaan ${pi + 1}`}
                      value={p.judul}
                      maxLength={500}
                      disabled={nonaktif}
                      onChange={(e) => ubahPertanyaan(bi, pi, (x) => ({ ...x, judul: e.target.value }))}
                      className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-1 text-[14px] text-primary outline-none focus:bg-subtle disabled:opacity-60"
                    />
                    <button
                      type="button"
                      disabled={nonaktif}
                      onClick={() => ubahPertanyaan(bi, pi, () => null)}
                      aria-label={`Hapus pertanyaan ${p.judul}`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-md text-secondary hover:bg-muted hover:text-[var(--danger)] disabled:opacity-40"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[12px] text-tertiary">
                    <span>{INFO_TIPE[p.tipe]?.label ?? p.tipe}</span>
                    {p.opsi?.pilihan?.length ? <span className="min-w-0 truncate">{p.opsi.pilihan.map((o) => o.label).join(' · ')}</span> : null}
                    <label className="ml-auto inline-flex items-center gap-1 text-secondary">
                      <input
                        type="checkbox"
                        checked={!!p.wajib}
                        disabled={nonaktif}
                        onChange={(e) => ubahPertanyaan(bi, pi, (x) => ({ ...x, wajib: e.target.checked }))}
                        className="accent-[var(--primary)]"
                      />
                      Wajib
                    </label>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}
