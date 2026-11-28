'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, useMemo } from 'react';
import { Menu, Search, Wifi, WifiOff } from 'lucide-react';

import { PeriodeSelector, type PilihanPeriode } from '@/components/layout/PeriodeSelector';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { useStatusRealtime } from '@/components/shared/realtime-status';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import type { RoleCode } from '@/lib/auth/permissions';
import {
  grupAktif,
  hrefAktif,
  susunMenu,
  type FaktaMenu,
  type GrupMenu,
} from '@/lib/navigasi/menu';

interface SiteHeaderProps {
  fakta: FaktaMenu;
  onBukaPalet: () => void;
  periode: PilihanPeriode[];
  periodeAktifId: string;
  roles: readonly RoleCode[];
}

/** Halaman yang tidak ada di menu peran (dibuka dari menu akun, Bantuan, atau tautan lain). */
const RUTE_LAIN: Record<string, string> = {
  profil: 'Profil',
  guide: 'Guide',
  aset: 'Aset desain',
  bantuan: 'Lapor bug',
  gantt: 'Gantt',
  acara: 'Acara Besar',
  admin: 'Administrasi',
  departemen: 'Departemen',
  form: 'Formulir',
  keuangan: 'Keuangan',
  proker: 'Program Kerja',
  sekretariat: 'Kesekretariatan',
  surat: 'Persuratan',
};

interface Remah {
  label: string;
  href?: string;
}

/**
 * Jejak halaman dari menu peran: grup aktif, lalu butir aktif bila berbeda. Rincian halaman
 * (nama acara, perihal surat) tetap di judul halaman, bukan di sini.
 */
export function susunRemah(pathname: string, menu: readonly GrupMenu[]): Remah[] {
  if (pathname === '/') return [{ label: 'Beranda' }];

  const aktif = hrefAktif(pathname, menu);
  const grup = menu.find((g) => g.slug !== 'beranda' && grupAktif(pathname, g, aktif));
  if (grup) {
    const butir = grup.items.find((i) => i.href === aktif);
    if (butir && butir.label !== grup.label)
      return [{ label: grup.label, href: grup.href }, { label: butir.label }];
    return [{ label: grup.label }];
  }

  const awal = pathname.split('/').filter(Boolean)[0] ?? '';
  return [{ label: RUTE_LAIN[awal] ?? 'HMIF Center' }];
}

export function SiteHeader({
  fakta,
  onBukaPalet,
  periode,
  periodeAktifId,
  roles,
}: SiteHeaderProps) {
  const pathname = usePathname();
  const statusRealtime = useStatusRealtime();
  const menu = useMemo(() => susunMenu(roles, fakta), [roles, fakta]);
  const remah = susunRemah(pathname, menu);

  return (
    <header
      data-slot="site-header"
      className="sticky top-0 z-30 flex h-(--header-height) shrink-0 items-center gap-2 border-b border-default bg-[var(--bg-base)]/90 backdrop-blur-sm supports-[backdrop-filter]:bg-[var(--bg-base)]/80 md:rounded-t-xl"
    >
      <div className="flex w-full min-w-0 items-center gap-1 px-3 sm:px-4 lg:gap-2 lg:px-6">
        {/* Dua tombol, dipilih CSS: di HP membuka laci, di layar lebar melipat sidebar. */}
        <SidebarTrigger className="-ml-1 size-10 md:hidden" aria-label="Buka navigasi">
          <Menu aria-hidden="true" />
        </SidebarTrigger>
        <SidebarTrigger
          className="-ml-1 hidden md:inline-flex"
          aria-label="Lipat atau perluas sidebar"
          title="Lipat atau perluas sidebar (Ctrl+B)"
        />
        <Separator
          orientation="vertical"
          className="mx-1 hidden data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center md:block"
        />

        <Breadcrumb className="min-w-0 flex-1">
          <BreadcrumbList className="flex-nowrap text-[13px]">
            {remah.map((r, i) => {
              const akhir = i === remah.length - 1;
              return (
                <Fragment key={`${r.label}-${i}`}>
                  <BreadcrumbItem className={akhir ? 'min-w-0' : 'hidden shrink-0 sm:inline-flex'}>
                    {akhir ? (
                      <BreadcrumbPage className="truncate font-medium text-primary">
                        {r.label}
                      </BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink asChild>
                        <Link href={r.href ?? '/'}>{r.label}</Link>
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                  {akhir ? null : <BreadcrumbSeparator className="hidden sm:list-item" />}
                </Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>

        {pathname === '/' ? (
          <span
            className="hidden h-8 items-center gap-1.5 rounded-md px-2 text-[12px] text-secondary lg:inline-flex"
            title={`Pembaruan langsung: ${statusRealtime}`}
            role="status"
          >
            {statusRealtime === 'terhubung' ? (
              <Wifi className="size-3.5 text-[var(--success)]" aria-hidden="true" />
            ) : (
              <WifiOff className="size-3.5 text-[var(--warning)]" aria-hidden="true" />
            )}
            <span className="hidden xl:inline">
              {statusRealtime === 'terhubung'
                ? 'Langsung terhubung'
                : statusRealtime === 'terputus'
                  ? 'Pembaruan terputus'
                  : 'Menghubungkan'}
            </span>
          </span>
        ) : null}

        <button
          type="button"
          className="inline-flex size-10 shrink-0 items-center justify-center gap-2 rounded-md border border-transparent text-[13px] text-tertiary transition-colors duration-fast hover:bg-muted hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 md:size-8 lg:h-8 lg:w-56 lg:justify-start lg:border-default lg:bg-subtle lg:px-2.5 lg:hover:border-strong lg:hover:bg-subtle motion-reduce:transition-none"
          aria-label="Buka pencarian dan command palette"
          onClick={onBukaPalet}
        >
          <Search className="size-4" aria-hidden="true" />
          <span className="hidden flex-1 text-left lg:inline">Cari…</span>
          <Kbd className="hidden lg:inline-flex">Ctrl K</Kbd>
        </button>

        <PeriodeSelector periode={periode} periodeAktifId={periodeAktifId} />
        <ThemeToggle />
      </div>
    </header>
  );
}
