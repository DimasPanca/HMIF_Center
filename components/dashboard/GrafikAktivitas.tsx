'use client';

import { useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, XAxis } from 'recharts';

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Select } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

import { Tulang } from './Tulang';
import type { TitikAktivitas } from './types';

type Rentang = '90' | '30' | '7';

const RENTANG: { nilai: Rentang; label: string; pendek: string }[] = [
  { nilai: '90', label: '3 bulan terakhir', pendek: '3 bulan' },
  { nilai: '30', label: '30 hari terakhir', pendek: '30 hari' },
  { nilai: '7', label: '7 hari terakhir', pendek: '7 hari' },
];

/**
 * Dua seri, bukan ditumpuk: "Saya" adalah bagian dari "Seluruh pengurus". Abu untuk latar
 * organisasi, biru primer untuk pengguna sendiri; legenda selalu tampil.
 */
const KONFIG = {
  semua: { label: 'Seluruh pengurus', color: 'var(--neutral)' },
  saya: { label: 'Saya', color: 'var(--primary)' },
} satisfies ChartConfig;

const hariBulan = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const tanggalLengkap = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const keTanggal = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * Grafik aktivitas Beranda: `ChartAreaInteractive` pada blok shadcn `dashboard-01`, diisi jumlah
 * perubahan data per hari dari audit log (ADR-065).
 */
export function GrafikAktivitas({ data }: { data: readonly TitikAktivitas[] }) {
  const [rentang, setRentang] = useState<Rentang>('30');

  const terpilih = useMemo(() => data.slice(-Number(rentang)), [data, rentang]);
  const total = useMemo(
    () =>
      terpilih.reduce((t, d) => ({ semua: t.semua + d.semua, saya: t.saya + d.saya }), {
        semua: 0,
        saya: 0,
      }),
    [terpilih],
  );
  const label = RENTANG.find((r) => r.nilai === rentang)!.label;

  return (
    <section
      aria-labelledby="grafik-aktivitas-judul"
      data-testid="beranda-grafik"
      data-slot="card"
      className="@container/card flex flex-col gap-4 rounded-xl border border-default bg-panel py-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-4">
        <div className="min-w-0">
          <h2
            id="grafik-aktivitas-judul"
            className="text-[16px] leading-6 font-semibold text-primary"
          >
            Aktivitas di HMIF Center
          </h2>
          <p className="mt-0.5 text-[13px] leading-5 text-secondary">
            <span className="tabular-nums">{total.semua.toLocaleString('id-ID')}</span> perubahan
            data dalam {label}
            <span className="hidden @[540px]/card:inline">
              , <span className="tabular-nums">{total.saya.toLocaleString('id-ID')}</span> di
              antaranya oleh Anda
            </span>
            .
          </p>
        </div>
        <ToggleGroup
          type="single"
          value={rentang}
          onValueChange={(v) => {
            if (v) setRentang(v as Rentang);
          }}
          variant="outline"
          size="sm"
          spacing={0}
          aria-label="Rentang waktu"
          className="hidden @[767px]/card:flex"
        >
          {RENTANG.map((r) => (
            <ToggleGroupItem key={r.nilai} value={r.nilai} className="px-3 text-[13px]">
              {r.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="w-36 @[767px]/card:hidden">
          <Select
            aria-label="Rentang waktu"
            placeholder={null}
            value={rentang}
            onChange={(e) => setRentang(e.target.value as Rentang)}
            className="h-8 text-[13px]"
          >
            {RENTANG.map((r) => (
              <option key={r.nilai} value={r.nilai}>
                {r.pendek}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {total.semua === 0 ? (
        <div className="px-4">
          <Empty className="min-h-[220px] border border-default">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Activity aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Belum ada aktivitas</EmptyTitle>
              <EmptyDescription>
                Grafik terisi begitu pengurus mulai membuat proker, surat, nota, atau tugas pada
                rentang ini.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <div className="px-2 sm:px-4">
          <ChartContainer config={KONFIG} className="aspect-auto h-[240px] w-full">
            <AreaChart data={terpilih} margin={{ left: 8, right: 8, top: 4 }}>
              <defs>
                <linearGradient id="isi-semua" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-semua)" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="var(--color-semua)" stopOpacity={0.04} />
                </linearGradient>
                <linearGradient id="isi-saya" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-saya)" stopOpacity={0.55} />
                  <stop offset="95%" stopColor="var(--color-saya)" stopOpacity={0.06} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="tanggal"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={32}
                tickFormatter={(v: string) => hariBulan.format(keTanggal(v))}
              />
              <ChartTooltip
                cursor={{ stroke: 'var(--border-strong)' }}
                content={
                  <ChartTooltipContent
                    indicator="dot"
                    labelFormatter={(v) => tanggalLengkap.format(keTanggal(String(v)))}
                  />
                }
              />
              <Area
                dataKey="semua"
                type="monotone"
                fill="url(#isi-semua)"
                stroke="var(--color-semua)"
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Area
                dataKey="saya"
                type="monotone"
                fill="url(#isi-saya)"
                stroke="var(--color-saya)"
                strokeWidth={2}
                isAnimationActive={false}
              />
              <ChartLegend content={<ChartLegendContent />} />
            </AreaChart>
          </ChartContainer>
        </div>
      )}
    </section>
  );
}

export function GrafikAktivitasSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat grafik aktivitas"
      className="flex flex-col gap-4 rounded-xl border border-default bg-panel p-4"
    >
      <div className="space-y-2">
        <Tulang className="h-5 w-48" />
        <Tulang className="h-4 w-72 max-w-full" />
      </div>
      <Tulang className="h-[240px] w-full rounded-lg" />
    </div>
  );
}
