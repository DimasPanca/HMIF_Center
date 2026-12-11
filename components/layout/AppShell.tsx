'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { usePathname } from 'next/navigation';

import { DhanaPanel } from '@/components/dhana/DhanaPanel';
import { AppSidebar, type JumlahApproval } from '@/components/layout/AppSidebar';
import { CommandPalette } from '@/components/layout/CommandPalette';
import type { PilihanPeriode } from '@/components/layout/PeriodeSelector';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SidebarInset, SidebarProvider, useSidebar } from '@/components/ui/sidebar';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { RoleCode } from '@/lib/auth/permissions';
import type { FaktaMenu } from '@/lib/navigasi/menu';

export type { JumlahApproval, PilihanPeriode };

interface AppShellProps {
  children: ReactNode;
  /** Keadaan lipat dari cookie `sidebar_state`, dibaca layout server supaya tidak berkedip. */
  defaultOpen?: boolean;
  email: string;
  fakta: FaktaMenu;
  jumlahApproval: JumlahApproval;
  nama: string;
  periode: PilihanPeriode[];
  periodeAktifId: string;
  roles: readonly RoleCode[];
}

/** Ukuran kerangka blok shadcn `dashboard-01` (ADR-065): sidebar 288 px, header 48 px. */
const UKURAN = {
  '--sidebar-width': 'calc(var(--spacing) * 72)',
  '--header-height': 'calc(var(--spacing) * 12)',
} as CSSProperties;

function Dhana({ buka, setBuka }: { buka: boolean; setBuka: (v: boolean) => void }) {
  const { state } = useSidebar();
  // Ruang Rapat Daring memakai bilah kontrol di bawah layar; tombol melayang akan menutupinya (Dhana tetap ada di menu).
  const diRapat = /^\/rapat\/hmf-[^/]+$/.test(usePathname() ?? '');
  return (
    <>
      {/* HP: sidebar tersembunyi, jadi Dhana mendapat tombol melayang di pojok kiri bawah. */}
      {!buka && !diRapat ? (
        <button
          type="button"
          data-testid="dhana-buka-hp"
          onClick={() => setBuka(true)}
          aria-haspopup="dialog"
          className="fixed bottom-4 left-4 z-30 flex h-12 items-center gap-2 rounded-full border border-default bg-panel px-4 text-[14px] font-medium text-primary shadow-[var(--shadow-md)] md:hidden"
        >
          <Sparkles className="size-4 text-[var(--primary)]" aria-hidden="true" /> Dhana
        </button>
      ) : null}
      <DhanaPanel
        buka={buka}
        onTutup={() => setBuka(false)}
        sidebarDilipat={state === 'collapsed'}
      />
    </>
  );
}

/**
 * Kerangka semua halaman dashboard: sidebar `inset`, header, dan panel isi (blok shadcn
 * `dashboard-01`). Menu tetap disusun `lib/navigasi/menu.ts` per peran (ADR-037).
 */
export function AppShell({
  children,
  defaultOpen = true,
  email,
  fakta,
  jumlahApproval,
  nama,
  periode,
  periodeAktifId,
  roles,
}: AppShellProps) {
  const [paletBuka, setPaletBuka] = useState(false);
  const [dhanaBuka, setDhanaBuka] = useState(false);

  return (
    <TooltipProvider>
      <SidebarProvider
        data-testid="app-shell"
        defaultOpen={defaultOpen}
        style={UKURAN}
        className="text-primary"
      >
        <AppSidebar
          dhanaBuka={dhanaBuka}
          email={email}
          fakta={fakta}
          jumlahApproval={jumlahApproval}
          nama={nama}
          onBukaDhana={() => setDhanaBuka(true)}
          onBukaPalet={() => setPaletBuka(true)}
          roles={roles}
        />
        <SidebarInset>
          <SiteHeader
            fakta={fakta}
            onBukaPalet={() => setPaletBuka(true)}
            periode={periode}
            periodeAktifId={periodeAktifId}
            roles={roles}
          />
          <div data-slot="isi-halaman" className="flex min-w-0 flex-1 flex-col">
            {children}
          </div>
        </SidebarInset>
        <CommandPalette open={paletBuka} onOpenChange={setPaletBuka} roles={roles} />
        <Dhana buka={dhanaBuka} setBuka={setDhanaBuka} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
