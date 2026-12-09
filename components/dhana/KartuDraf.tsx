'use client';

/**
 * Kartu draf Dhana agent (ADR-080): pratinjau apa yang akan dibuat, bisa diubah dulu, lalu
 * pengguna menekan Konfirmasi. Baru saat itu peramban memanggil route fitur biasa (`jalankanDraf`),
 * jadi tidak ada yang tersimpan sebelum pengguna setuju.
 *
 * Test id: dhana-kartu-draf, dhana-draf-medan-<medan>, dhana-draf-rujukan-<medan>,
 * dhana-draf-konfirmasi, dhana-draf-batal, dhana-draf-hasil, dhana-draf-galat.
 */

import { CheckCircle2, ExternalLink, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { z } from 'zod';

import { type IsiForm, PratinjauForm } from '@/components/dhana/PratinjauForm';
import { Button } from '@/components/ui/button';
import { REGISTRI } from '@/lib/dhana/agent/aksi';
import { type HasilJalan, jalankanDraf, LABEL_RUJUKAN } from '@/lib/dhana/agent/jalankan';
import type { DrafKlien } from '@/lib/dhana/agent/susun';

type Status = 'siap' | 'menjalankan' | 'batal' | 'selesai';
type SkemaJson = {
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  format?: string;
  pattern?: string;
  maxLength?: number;
  description?: string;
  properties?: Record<string, SkemaJson>;
  anyOf?: SkemaJson[];
  oneOf?: SkemaJson[];
};

const kelasInput =
  'w-full rounded-lg border border-default bg-panel px-3 text-[14px] text-primary outline-none focus:border-[var(--border-focus)] disabled:opacity-60';
const labelMedan = (k: string) => (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_id$/, '').replaceAll('_', ' ');

/** Kumpulkan properti tingkat atas, termasuk dari varian union (mis. kategori proker). */
function propertiSkema(s: SkemaJson): Record<string, SkemaJson> {
  const hasil: Record<string, SkemaJson> = { ...(s.properties ?? {}) };
  for (const v of [...(s.anyOf ?? []), ...(s.oneOf ?? [])]) for (const [k, p] of Object.entries(propertiSkema(v))) hasil[k] ??= p;
  return hasil;
}

/** Penyunting medan generik dari JSON Schema aksi: teks, tanggal, angka, ya/tidak, pilihan. */
function MedanGenerik({ skema, isi, onUbah, nonaktif }: { skema: SkemaJson; isi: Record<string, unknown>; onUbah: (isi: Record<string, unknown>) => void; nonaktif: boolean }) {
  const prop = propertiSkema(skema);
  const kunci = Object.keys(isi).filter((k) => prop[k] || typeof isi[k] !== 'object');
  return (
    <div className="space-y-2.5">
      {kunci.map((k) => {
        const s = prop[k] ?? {};
        const v = isi[k];
        const tipe = Array.isArray(s.type) ? s.type.find((t) => t !== 'null') : s.type;
        const umum = { 'data-testid': `dhana-draf-medan-${k}`, disabled: nonaktif || s.const !== undefined };
        let kendali: React.ReactNode;
        if (s.enum?.length || s.const !== undefined) {
          const pilihan = (s.enum ?? [s.const]).filter((x) => x !== null).map(String);
          kendali = (
            <select {...umum} value={v == null ? '' : String(v)} onChange={(e) => onUbah({ ...isi, [k]: e.target.value })} className={`${kelasInput} h-9`}>
              {pilihan.map((o) => (
                <option key={o} value={o}>
                  {o.replaceAll('_', ' ').toLowerCase()}
                </option>
              ))}
            </select>
          );
        } else if (tipe === 'boolean') {
          kendali = <input {...umum} type="checkbox" checked={!!v} onChange={(e) => onUbah({ ...isi, [k]: e.target.checked })} className="accent-[var(--primary)]" />;
        } else if (tipe === 'number' || tipe === 'integer') {
          kendali = (
            <input
              {...umum}
              type="number"
              value={typeof v === 'number' ? v : ''}
              onChange={(e) => onUbah({ ...isi, [k]: e.target.value === '' ? null : Number(e.target.value) })}
              className={`${kelasInput} h-9 tabular-nums`}
            />
          );
        } else if (tipe === 'string' || typeof v === 'string' || v == null) {
          const tanggal = s.format === 'date' || /\\d\{4\}-\\d\{2\}-\\d\{2\}/.test(s.pattern ?? '') || /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
          const panjang = (s.maxLength ?? 0) > 300 || String(v ?? '').length > 80;
          kendali = panjang ? (
            <textarea {...umum} rows={3} value={String(v ?? '')} onChange={(e) => onUbah({ ...isi, [k]: e.target.value })} className={`${kelasInput} resize-y py-2 leading-5`} />
          ) : (
            <input {...umum} type={tanggal ? 'date' : 'text'} value={String(v ?? '')} onChange={(e) => onUbah({ ...isi, [k]: e.target.value })} className={`${kelasInput} h-9`} />
          );
        } else if (Array.isArray(v) && v.every((x) => x && typeof x === 'object')) {
          // Daftar objek (mis. task Gantt): tampil sebagai daftar ringkas, diubah lewat percakapan.
          kendali = (
            <ol data-testid={`dhana-draf-medan-${k}`} className="space-y-1 rounded-lg border border-default bg-panel p-2 text-[13px] text-primary">
              {v.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-tertiary tabular-nums">{i + 1}.</span>
                  <span className="min-w-0 flex-1">{Object.values(x as Record<string, unknown>).filter((y) => typeof y === 'string' || typeof y === 'number').join(' · ')}</span>
                </li>
              ))}
            </ol>
          );
        } else {
          kendali = <p className="text-[13px] text-secondary">{Array.isArray(v) ? v.join(', ') : 'Diatur otomatis'}</p>;
        }
        return (
          <label key={k} className="block space-y-1">
            <span className="text-[12px] font-medium text-secondary">{s.description ?? labelMedan(k)}</span>
            {kendali}
          </label>
        );
      })}
    </div>
  );
}

export function KartuDraf({ draf, nonaktif = false }: { draf: DrafKlien; nonaktif?: boolean }) {
  const aksi = REGISTRI[draf.aksi];
  const skema = useMemo(() => (aksi ? (z.toJSONSchema(aksi.skemaAi) as SkemaJson) : {}), [aksi]);
  const [isi, setIsi] = useState<Record<string, unknown>>(draf.isi);
  const [rujukan, setRujukan] = useState<Record<string, string | null>>(() => Object.fromEntries(draf.rujukan.map((r) => [r.medan, r.terpilih])));
  const [status, setStatus] = useState<Status>('siap');
  const [hasil, setHasil] = useState<HasilJalan | null>(null);
  const kunci = nonaktif || status !== 'siap';

  async function konfirmasi() {
    setStatus('menjalankan');
    const h = await jalankanDraf(draf, isi, rujukan);
    setHasil(h);
    // Gagal sebelum ada yang tersimpan → boleh diperbaiki lalu dikonfirmasi lagi.
    setStatus(h.ok || 'tautanSebagian' in h ? 'selesai' : 'siap');
  }

  return (
    <div data-testid="dhana-kartu-draf" className="space-y-3 rounded-xl border border-default bg-subtle p-3">
      <div>
        <p className="text-[12px] font-medium tracking-wide text-tertiary uppercase">Draf · {draf.label}</p>
        <p className="mt-0.5 text-[14px] leading-6 text-primary">{draf.ringkasan}</p>
      </div>

      {draf.aksi === 'form.buat' ? (
        <PratinjauForm isi={isi as IsiForm} onUbah={(x) => setIsi(x)} nonaktif={kunci} />
      ) : (
        <MedanGenerik skema={skema} isi={isi} onUbah={setIsi} nonaktif={kunci} />
      )}

      {draf.rujukan.map((r) => (
        <label key={r.medan} className="block space-y-1">
          <span className="text-[12px] font-medium text-secondary">
            {LABEL_RUJUKAN[r.jenis].charAt(0).toUpperCase() + LABEL_RUJUKAN[r.jenis].slice(1)}
            {r.wajib ? '' : ' (opsional)'}
          </span>
          <select
            data-testid={`dhana-draf-rujukan-${r.medan}`}
            value={rujukan[r.medan] ?? ''}
            disabled={kunci}
            onChange={(e) => setRujukan((x) => ({ ...x, [r.medan]: e.target.value || null }))}
            className={`${kelasInput} h-9`}
          >
            <option value="">{r.wajib ? `Pilih ${LABEL_RUJUKAN[r.jenis]}…` : 'Tidak ada'}</option>
            {r.opsi.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nama}
              </option>
            ))}
          </select>
        </label>
      ))}

      {hasil && !hasil.ok ? (
        <div data-testid="dhana-draf-galat" role="alert" className="flex gap-2 rounded-lg bg-[var(--danger-subtle)] px-3 py-2 text-[13px] leading-5 text-[var(--danger)]">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p>{hasil.pesan}</p>
            {hasil.tautanSebagian ? (
              <p>
                Sebagian sudah tersimpan.{' '}
                <Link href={hasil.tautanSebagian} className="font-medium underline">
                  Buka dan lengkapi di sana
                </Link>
                .
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {hasil?.ok ? (
        <div data-testid="dhana-draf-hasil" role="status" className="flex items-center gap-2 rounded-lg border border-default bg-panel px-3 py-2 text-[13px] text-primary">
          <CheckCircle2 className="size-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
          <span className="flex-1">Berhasil dibuat.</span>
          <Link href={hasil.tautan} className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline">
            Buka <ExternalLink className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : status === 'batal' ? (
        <p className="text-[13px] text-tertiary">Dibatalkan. Tidak ada yang dibuat.</p>
      ) : status !== 'selesai' ? (
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={kunci} data-testid="dhana-draf-batal" onClick={() => setStatus('batal')}>
            Batal
          </Button>
          <Button type="button" size="sm" disabled={kunci} loading={status === 'menjalankan'} data-testid="dhana-draf-konfirmasi" onClick={() => void konfirmasi()}>
            Konfirmasi &amp; buat
          </Button>
        </div>
      ) : null}
    </div>
  );
}
