import Link from 'next/link';
import { ClipboardList, MessageSquareQuote, Users } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';

export interface RekapTampil {
  form_id: string;
  judul: string;
  proker: string;
  status: string;
  responden: number;
  indeks: number | null;
  skala: { judul: string; rerata: number | null; maks: number; dijawab: number }[];
  saran: string[];
}

/** Indeks 0–100 → status. Ambang mengikuti kebiasaan evaluasi acara HMIF: ≥ 80 baik, < 60 perlu perhatian. */
function nadaIndeks(n: number | null): {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  label: string;
} {
  if (n === null) return { tone: 'neutral', label: 'Belum ada nilai' };
  if (n >= 80) return { tone: 'success', label: 'Baik' };
  if (n >= 60) return { tone: 'warning', label: 'Cukup' };
  return { tone: 'danger', label: 'Perlu perhatian' };
}

function BarisSkala({ s }: { s: RekapTampil['skala'][number] }) {
  const persen = s.rerata === null ? 0 : Math.max(0, Math.min(100, (s.rerata / s.maks) * 100));
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
      <span className="truncate text-[13px] text-secondary" title={s.judul}>
        {s.judul}
      </span>
      <span className="text-[13px] font-medium text-primary tabular-nums">
        {s.rerata === null ? '-' : s.rerata.toFixed(2)}
        <span className="font-normal text-tertiary"> / {s.maks}</span>
      </span>
      <span
        className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${s.judul}: rerata ${s.rerata ?? 'belum ada'} dari ${s.maks}, ${s.dijawab} jawaban`}
      >
        <span
          className="block h-full rounded-full bg-[var(--primary)]"
          style={{ width: `${persen}%` }}
        />
      </span>
    </li>
  );
}

export function PanelEvaluasiProker({ data }: { data: readonly RekapTampil[] }) {
  if (data.length === 0) {
    return (
      <Empty className="min-h-[260px] border border-default">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ClipboardList aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>Belum ada form evaluasi proker Kaderisasi</EmptyTitle>
          <EmptyDescription>
            Rekap muncul otomatis setelah panitia KT1, LK, atau proker Kaderisasi lain membuat form
            kategori Evaluasi Acara di tab Formulir acaranya.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const totalResponden = data.reduce((a, r) => a + r.responden, 0);
  const berindeks = data.filter((r) => r.indeks !== null);
  const rerataIndeks = berindeks.length
    ? Math.round(berindeks.reduce((a, r) => a + r.indeks!, 0) / berindeks.length)
    : null;

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-3 gap-3" aria-label="Ringkasan evaluasi">
        {[
          ['Form evaluasi', String(data.length)],
          ['Total responden', String(totalResponden)],
          ['Indeks rata-rata', rerataIndeks === null ? '-' : `${rerataIndeks}`],
        ].map(([label, nilai]) => (
          <div key={label} className="rounded-xl border border-default bg-panel px-4 py-3">
            <dt className="text-[12px] text-secondary">{label}</dt>
            <dd className="mt-1 text-[22px] leading-7 font-semibold text-primary tabular-nums">
              {nilai}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-[12px] text-tertiary">
        Indeks = rerata semua pertanyaan skala, dinormalkan ke 0–100. Saran ditampilkan tanpa nama
        responden.
      </p>

      <ul className="grid gap-3 xl:grid-cols-2" data-testid="rekap-evaluasi">
        {data.map((r) => {
          const n = nadaIndeks(r.indeks);
          return (
            <li
              key={r.form_id}
              className="flex flex-col gap-4 rounded-xl border border-default bg-panel p-4"
            >
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-medium text-tertiary">{r.proker}</p>
                  <Link
                    href={`/form/${r.form_id}/respons`}
                    className="text-[15px] leading-5 font-semibold text-primary hover:underline"
                  >
                    {r.judul}
                  </Link>
                  <p className="mt-1 flex items-center gap-1.5 text-[12px] text-secondary">
                    <Users className="size-3.5" aria-hidden="true" />
                    {r.responden} responden
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span
                    className={cn(
                      'text-[28px] leading-8 font-semibold tabular-nums',
                      r.indeks === null ? 'text-tertiary' : 'text-primary',
                    )}
                  >
                    {r.indeks ?? '-'}
                  </span>
                  <Badge variant="soft" tone={n.tone}>
                    {n.label}
                  </Badge>
                </div>
              </div>
              {r.skala.length ? (
                <ul className="grid gap-2.5">
                  {r.skala.map((s, i) => (
                    <BarisSkala key={`${s.judul}-${i}`} s={s} />
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-tertiary">Form ini tidak punya pertanyaan skala.</p>
              )}
              {r.saran.length ? (
                <div className="grid gap-1.5 border-t border-subtle pt-3">
                  <p className="flex items-center gap-1.5 text-[12px] font-medium text-secondary">
                    <MessageSquareQuote className="size-3.5" aria-hidden="true" />
                    Saran terbaru
                  </p>
                  <ul className="grid gap-1.5">
                    {r.saran.map((s, i) => (
                      <li
                        key={i}
                        className="line-clamp-2 rounded-md bg-subtle px-2.5 py-1.5 text-[13px] leading-5 text-secondary"
                      >
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
