'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, ChevronRight, CircleCheck, OctagonAlert, SignalHigh } from 'lucide-react';

import { DeadlineBadge } from '@/components/shared/DeadlineBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Select } from '@/components/ui/select';
import { STATUS_VALUES, StatusPill, type DomainStatus } from '@/components/ui/status-pill';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { AmbangDeadline } from '@/lib/deadline';
import { cn } from '@/lib/utils';
import { formatRupiah } from '@/lib/utils/format-rupiah';
import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import { Tulang } from './Tulang';
import type { TabKerja } from './susun-kerja';
import type { ItemDashboard } from './types';

/** Ambang & "hari ini" deadline dari server (lib/deadline-config.ts). */
export interface TenggatDashboard {
  ambang: AmbangDeadline;
  hariIni: string;
}

function formatNilai(item: ItemDashboard): string | null {
  if (item.nilai === undefined) return null;
  if (typeof item.nilai === 'string') return item.nilai;
  if (item.format === 'rupiah') return formatRupiah(item.nilai);
  if (item.format === 'persen') return `${item.nilai.toLocaleString('id-ID')}%`;
  return item.nilai.toLocaleString('id-ID');
}

function labelKode(nilai: string): string {
  return nilai
    .toLocaleLowerCase('id-ID')
    .replaceAll('_', ' ')
    .replace(/^./, (huruf) => huruf.toLocaleUpperCase('id-ID'));
}

function Status({ nilai }: { nilai: string }) {
  if ((STATUS_VALUES as readonly string[]).includes(nilai))
    return <StatusPill status={nilai as DomainStatus} />;
  return <Badge variant="outline">{labelKode(nilai)}</Badge>;
}

function Prioritas({ nilai }: { nilai?: string }) {
  if (nilai === 'KRITIS') {
    return (
      <Badge variant="outline" tone="danger">
        <OctagonAlert data-slot="badge-icon" aria-hidden="true" />
        Kritis
      </Badge>
    );
  }
  if (nilai === 'TINGGI') {
    return (
      <Badge variant="outline" tone="warning">
        <SignalHigh data-slot="badge-icon" aria-hidden="true" />
        Tinggi
      </Badge>
    );
  }
  return null;
}

function Tabel({ tab, tenggat }: { tab: TabKerja; tenggat?: TenggatDashboard }) {
  const ada = {
    status: tab.data.some((d) => d.status),
    prioritas: tab.data.some((d) => d.prioritas === 'KRITIS' || d.prioritas === 'TINGGI'),
    waktu: tab.data.some((d) => d.deadline || d.tanggal),
    nilai: tab.data.some((d) => d.nilai !== undefined),
    tautan: tab.data.some((d) => d.href),
  };
  const waktuTenggat = tab.data.some((d) => d.deadline);
  const th =
    'h-9 px-3 text-left text-[12px] font-medium whitespace-nowrap text-secondary first:pl-4 last:pr-4';
  const td = 'px-3 py-2 align-middle first:pl-4 last:pr-4';

  return (
    <div
      data-kartu-hp
      className="overflow-hidden rounded-lg border border-default max-md:rounded-none max-md:border-0 max-md:[&_tbody]:p-0"
    >
      <table className="w-full border-collapse text-[13px]">
        <thead className="bg-subtle">
          <tr className="border-b border-default">
            <th scope="col" className={th}>
              {tab.judul}
            </th>
            {ada.status ? (
              <th scope="col" className={th}>
                Status
              </th>
            ) : null}
            {ada.prioritas ? (
              <th scope="col" className={th}>
                Prioritas
              </th>
            ) : null}
            {ada.waktu ? (
              <th scope="col" className={th}>
                {waktuTenggat ? 'Tenggat' : 'Tanggal'}
              </th>
            ) : null}
            {ada.nilai ? (
              <th scope="col" className={cn(th, 'text-right')}>
                Nilai
              </th>
            ) : null}
            {ada.tautan ? (
              <th scope="col" className={cn(th, 'w-10')}>
                <span className="sr-only">Buka</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)]">
          {tab.data.map((item) => {
            const nilai = formatNilai(item);
            return (
              <tr
                key={item.id}
                className={cn(
                  'group/baris relative transition-colors duration-fast motion-reduce:transition-none',
                  item.href && 'hover:bg-subtle',
                )}
              >
                <td className={cn(td, 'max-w-0 min-w-48 md:w-[46%]')}>
                  {item.href ? (
                    // Seluruh baris dapat diklik; nama tautannya judul butir.
                    <Link
                      href={item.href}
                      className="block truncate font-medium text-primary outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-[var(--border-focus)] focus-visible:after:ring-inset"
                    >
                      {item.label}
                    </Link>
                  ) : (
                    <p className="truncate font-medium text-primary">{item.label}</p>
                  )}
                  {item.keterangan ? (
                    <p className="mt-0.5 truncate text-[12px] leading-4 text-tertiary">
                      {item.keterangan}
                    </p>
                  ) : null}
                </td>
                {ada.status ? (
                  <td className={cn(td, 'whitespace-nowrap')} data-label="Status">
                    {item.status ? <Status nilai={item.status} /> : null}
                  </td>
                ) : null}
                {ada.prioritas ? (
                  <td className={cn(td, 'whitespace-nowrap')} data-label="Prioritas">
                    <Prioritas nilai={item.prioritas} />
                  </td>
                ) : null}
                {ada.waktu ? (
                  <td
                    className={cn(td, 'whitespace-nowrap text-secondary tabular-nums')}
                    data-label={waktuTenggat ? 'Tenggat' : 'Tanggal'}
                  >
                    {item.deadline ? (
                      <DeadlineBadge
                        deadline={item.deadline}
                        ambang={tenggat?.ambang}
                        hariIni={tenggat?.hariIni}
                        className="text-[12px]"
                      />
                    ) : item.tanggal ? (
                      <span>{formatTanggalPendek(item.tanggal)}</span>
                    ) : null}
                  </td>
                ) : null}
                {ada.nilai ? (
                  <td
                    className={cn(
                      td,
                      'text-right font-medium whitespace-nowrap text-primary tabular-nums',
                    )}
                    data-label="Nilai"
                  >
                    {nilai ? <span>{nilai}</span> : null}
                  </td>
                ) : null}
                {ada.tautan ? (
                  <td className={cn(td, 'w-10 text-right max-md:hidden')} data-label="">
                    {item.href ? (
                      <ChevronRight
                        aria-hidden="true"
                        className="ml-auto size-4 text-tertiary transition-colors duration-fast group-hover/baris:text-primary motion-reduce:transition-none"
                      />
                    ) : null}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Daftar kerja Beranda: `DataTable` bertab pada blok shadcn `dashboard-01`. Setiap tab adalah satu
 * daftar dari peran pengguna (antrean persetujuan, tugas, kendala, dan seterusnya), diurutkan
 * server menurut urgensi. Tab pertama yang berisi dibuka lebih dulu.
 */
export function DaftarKerja({
  tab,
  tenggat,
}: {
  tab: readonly TabKerja[];
  tenggat?: TenggatDashboard;
}) {
  const awal = tab.find((t) => t.data.length > 0)?.kunci ?? tab[0]?.kunci ?? '';
  const [aktif, setAktif] = useState(awal);
  if (tab.length === 0) return null;
  const terpilih = tab.find((t) => t.kunci === aktif) ?? tab[0]!;

  return (
    <Tabs
      value={terpilih.kunci}
      onValueChange={setAktif}
      className="gap-4"
      data-testid="beranda-daftar-kerja"
    >
      <div className="flex items-center justify-between gap-3 px-4 lg:px-6">
        <h2 className="sr-only">Daftar kerja</h2>
        {/* Layar sempit: pilihan tab menjadi satu kotak pilih supaya tidak meluap. */}
        <div className="min-w-0 flex-1 @4xl/main:hidden">
          <Select
            aria-label="Pilih daftar"
            placeholder={null}
            value={terpilih.kunci}
            onChange={(e) => setAktif(e.target.value)}
            className="h-8 text-[13px]"
          >
            {tab.map((t) => (
              <option key={t.kunci} value={t.kunci}>
                {t.judul} ({t.data.length})
              </option>
            ))}
          </Select>
        </div>
        <TabsList className="hidden @4xl/main:flex">
          {tab.map((t) => (
            <TabsTrigger key={t.kunci} value={t.kunci} className="px-2.5 text-[13px]">
              {t.judul}
              {t.data.length > 0 ? (
                <Badge
                  tone={t.kunci === 'approval-antrian' ? 'warning' : 'neutral'}
                  data-testid={
                    t.kunci === 'approval-antrian' ? 'dashboard-approval-badge' : undefined
                  }
                  className="h-[18px] rounded-full px-1.5 tabular-nums"
                >
                  {t.data.length}
                </Badge>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
        {terpilih.href ? (
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link href={terpilih.href}>
              Lihat semua
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        ) : null}
      </div>

      {tab.map((t) => (
        <TabsContent
          key={t.kunci}
          value={t.kunci}
          data-testid={`dashboard-card-${t.kunci}`}
          className="px-4 outline-none lg:px-6"
        >
          {t.data.length > 0 ? (
            <Tabel tab={t} tenggat={tenggat} />
          ) : (
            <Empty className="min-h-[200px] border border-default">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <CircleCheck aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>Tidak ada yang perlu ditindak</EmptyTitle>
                <EmptyDescription>Daftar &quot;{t.judul}&quot; sedang kosong.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}

export function DaftarKerjaSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat daftar kerja" className="space-y-4 px-4 lg:px-6">
      <Tulang className="h-8 w-80 max-w-full" />
      <div className="overflow-hidden rounded-lg border border-default">
        <Tulang className="h-9 w-full rounded-none" />
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-t border-subtle px-4 py-3">
            <Tulang className="h-4 w-2/5" />
            <Tulang className="h-5 w-24 rounded-full" />
            <Tulang className="ml-auto h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
