'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState, type ComponentType, type FormEvent } from 'react';
import {
  Archive,
  BadgeCheck,
  BookOpen,
  Bug,
  Building2,
  CalendarDays,
  ChevronDown,
  CircleDollarSign,
  CirclePlus,
  CircleUserRound,
  ClipboardCheck,
  ClipboardList,
  DatabaseBackup,
  EllipsisVertical,
  FilePlus2,
  Files,
  FileText,
  FolderArchive,
  Gauge,
  History,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  LayoutGrid,
  LayoutTemplate,
  ListChecks,
  LogOut,
  Palette,
  ReceiptText,
  ScrollText,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  SquarePlus,
  Target,
  type LucideProps,
  UserCog,
  Users,
  Video,
  X,
} from 'lucide-react';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { labelPeran } from '@/lib/auth/label-peran';
import { can, type RoleCode } from '@/lib/auth/permissions';
import {
  grupAktif,
  hrefAktif,
  susunMenu,
  type BadgeMenu,
  type FaktaMenu,
  type GrupMenu,
  type IkonMenu,
} from '@/lib/navigasi/menu';
import { cn } from '@/lib/utils';

export type JumlahApproval = Record<BadgeMenu, number>;

interface AppSidebarProps {
  dhanaBuka: boolean;
  email: string;
  fakta: FaktaMenu;
  jumlahApproval: JumlahApproval;
  nama: string;
  onBukaDhana: () => void;
  onBukaPalet: () => void;
  roles: readonly RoleCode[];
}

/**
 * Ikon per butir. Susunan menu dan hak aksesnya diputuskan `lib/navigasi/menu.ts` lewat `can()`
 * (kontrak T-051, ADR-037); komponen ini hanya merender.
 */
const IKON: Record<IkonMenu, ComponentType<LucideProps>> = {
  beranda: LayoutDashboard,
  proker: ListChecks,
  tambah: SquarePlus,
  kalender: CalendarDays,
  gantt: Gauge,
  approval: ClipboardCheck,
  acara: Target,
  surat: FileText,
  'buat-surat': FilePlus2,
  massal: Files,
  arsip: Archive,
  'sk-aktif': BadgeCheck,
  keuangan: CircleDollarSign,
  nota: ReceiptText,
  verifikasi: ShieldCheck,
  sekretariat: FolderArchive,
  notulensi: ScrollText,
  pengurus: Users,
  ruangan: Building2,
  departemen: Building2,
  kanban: KanbanSquare,
  kendala: ShieldAlert,
  admin: Settings,
  pengguna: UserCog,
  periode: CalendarDays,
  backup: DatabaseBackup,
  audit: History,
  formulir: ClipboardList,
  template: LayoutTemplate,
  bug: Bug,
  ruang: LayoutGrid,
  rapat: Video,
};

/**
 * Bantuan (ADR-060): untuk semua peran, di bawah menu peran. Di luar susunan per peran ADR-037.
 */
const BANTUAN = [
  { label: 'Guide', href: '/guide', ikon: BookOpen, testid: 'sidebar-bantuan-guide' },
  // Aset desain Kominfo (ADR-070): semua pengurus mengunduh logo dan palet resmi.
  { label: 'Aset desain', href: '/aset', ikon: Palette, testid: 'sidebar-bantuan-aset' },
  {
    label: 'Lapor bug',
    href: '/bantuan/lapor-bug',
    ikon: Bug,
    testid: 'sidebar-bantuan-lapor-bug',
  },
] as const;

interface PilihanBuat {
  label: string;
  href: string;
  ikon: ComponentType<LucideProps>;
}

/** Yang boleh dibuat pengguna ini, dari matriks izin. Urutannya mengikuti seberapa sering dipakai. */
function pilihanBuat(roles: readonly RoleCode[], fakta: FaktaMenu): PilihanBuat[] {
  const hasil: PilihanBuat[] = [];
  if (can(roles, 'proker.create'))
    hasil.push({ label: 'Program kerja', href: '/proker/baru', ikon: ListChecks });
  if (can(roles, 'surat.create'))
    hasil.push({ label: 'Surat', href: '/surat/baru', ikon: FileText });
  if (can(roles, 'notulensi.create'))
    hasil.push({ label: 'Notulensi', href: '/sekretariat/notulensi/baru', ikon: ScrollText });
  if (can(roles, 'form.create'))
    hasil.push({ label: 'Formulir', href: '/form/baru', ikon: ClipboardList });
  // Nota hanya bisa diunggah panitia acara (sama dengan syarat butir "Upload Nota" di menu).
  if (can(roles, 'nota.create') && fakta.panitia)
    hasil.push({ label: 'Nota', href: '/keuangan/nota/upload', ikon: ReceiptText });
  return hasil;
}

interface KotakMasuk {
  href: string;
  jumlah: number;
}

/** Antrean persetujuan milik pengguna: yang paling banyak isinya dibuka lebih dulu. */
function kotakMasuk(roles: readonly RoleCode[], jumlah: JumlahApproval): KotakMasuk | null {
  const antrean: { href: string; n: number }[] = [];
  if (can(roles, 'proker.approve')) antrean.push({ href: '/proker/approval', n: jumlah.proker });
  if (can(roles, 'surat.approve')) antrean.push({ href: '/surat/approval', n: jumlah.surat });
  if (can(roles, 'nota.verify'))
    antrean.push({ href: '/keuangan/nota/verifikasi', n: jumlah.nota });
  if (antrean.length === 0) return null;
  const terbanyak = antrean.reduce((a, b) => (b.n > a.n ? b : a));
  return { href: terbanyak.href, jumlah: antrean.reduce((t, a) => t + a.n, 0) };
}

/** Butir tunggal yang berurutan disatukan; grup bersubmenu berdiri sendiri dengan labelnya. */
type Bagian = { jenis: 'tunggal'; grup: GrupMenu[] } | { jenis: 'grup'; grup: GrupMenu };

function bagiMenu(daftar: readonly GrupMenu[]): Bagian[] {
  const hasil: Bagian[] = [];
  for (const g of daftar) {
    if (g.items.length > 0) {
      hasil.push({ jenis: 'grup', grup: g });
      continue;
    }
    const akhir = hasil.at(-1);
    if (akhir?.jenis === 'tunggal') akhir.grup.push(g);
    else hasil.push({ jenis: 'tunggal', grup: [g] });
  }
  return hasil;
}

function LencanaAngka({ nilai }: { nilai: number }) {
  if (nilai <= 0) return null;
  return (
    <SidebarMenuBadge className="bg-[var(--primary)] text-[var(--primary-text)]">
      {nilai > 99 ? '99+' : nilai}
    </SidebarMenuBadge>
  );
}

const TandaBaca = ({ className }: { className?: string }) => (
  <span
    className={cn(
      'rounded-full bg-muted px-1.5 text-[10px] leading-4 font-medium text-tertiary',
      className,
    )}
  >
    Lihat saja
  </span>
);

function BarisCepat({
  buat,
  inbox,
  onBukaPalet,
}: {
  buat: PilihanBuat[];
  inbox: KotakMasuk | null;
  onBukaPalet: () => void;
}) {
  const { isMobile } = useSidebar();

  let utama: React.ReactNode;
  if (buat.length > 1) {
    utama = (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton variant="primary" tooltip="Buat baru" data-testid="sidebar-buat">
            <CirclePlus aria-hidden="true" />
            <span className="flex-1">Buat baru</span>
            <ChevronDown
              aria-hidden="true"
              className="opacity-80 group-data-[collapsible=icon]:hidden"
            />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={isMobile ? 'bottom' : 'right'}
          align="start"
          className="min-w-52"
        >
          <DropdownMenuLabel>Buat baru</DropdownMenuLabel>
          {buat.map((b) => (
            <DropdownMenuItem key={b.href} asChild>
              <Link href={b.href}>
                <b.ikon aria-hidden="true" />
                {b.label}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  } else if (buat.length === 1) {
    const satu = buat[0]!;
    utama = (
      <SidebarMenuButton
        asChild
        variant="primary"
        tooltip={`Buat ${satu.label.toLowerCase()}`}
        data-testid="sidebar-buat"
      >
        <Link href={satu.href}>
          <CirclePlus aria-hidden="true" />
          <span>Buat {satu.label.toLowerCase()}</span>
        </Link>
      </SidebarMenuButton>
    );
  } else {
    // Peran tanpa hak membuat (mis. BPH): tempat yang sama dipakai untuk pencarian.
    utama = (
      <SidebarMenuButton
        variant="outline"
        tooltip="Cari (Ctrl+K)"
        onClick={onBukaPalet}
        data-testid="sidebar-cari"
      >
        <Search aria-hidden="true" />
        <span className="flex-1 text-tertiary">Cari…</span>
        <Kbd className="group-data-[collapsible=icon]:hidden">Ctrl K</Kbd>
      </SidebarMenuButton>
    );
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem className="flex items-center gap-2">
        {utama}
        {inbox ? (
          <Button
            asChild
            variant="outline"
            size="icon-sm"
            className="relative size-10 shrink-0 group-data-[collapsible=icon]:hidden md:size-8"
          >
            <Link
              href={inbox.href}
              data-testid="sidebar-kotak-masuk"
              aria-label={
                inbox.jumlah > 0
                  ? `Antrean persetujuan, ${inbox.jumlah} menunggu`
                  : 'Antrean persetujuan, kosong'
              }
              title={
                inbox.jumlah > 0
                  ? `${inbox.jumlah} menunggu persetujuan Anda`
                  : 'Tidak ada yang menunggu persetujuan'
              }
            >
              <Inbox aria-hidden="true" />
              {inbox.jumlah > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--primary)] px-1 text-[10px] leading-4 font-semibold text-[var(--primary-text)] tabular-nums ring-2 ring-[var(--bg-subtle)]"
                >
                  {inbox.jumlah > 99 ? '99+' : inbox.jumlah}
                </span>
              ) : null}
            </Link>
          </Button>
        ) : null}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function MenuPengguna({
  email,
  nama,
  roles,
}: {
  email: string;
  nama: string;
  roles: readonly RoleCode[];
}) {
  const { isMobile } = useSidebar();
  const [keluar, setKeluar] = useState(false);

  async function logout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setKeluar(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.assign('/login');
    }
  }

  const peran = labelPeran(roles);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              tooltip={nama}
              data-testid="menu-pengguna"
              aria-label={`Menu akun ${nama}`}
            >
              <Avatar name={nama} size="md" className="rounded-lg" />
              <div className="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-[13px] font-medium text-primary">{nama}</span>
                <span className="truncate text-[12px] text-tertiary">{peran}</span>
              </div>
              <EllipsisVertical
                aria-hidden="true"
                className="ml-auto text-tertiary group-data-[collapsible=icon]:hidden"
              />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? 'top' : 'right'}
            align="end"
            sideOffset={6}
            className="w-64"
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2.5 px-1.5 py-1.5">
                <Avatar name={nama} size="md" className="rounded-lg" />
                <div className="grid min-w-0 flex-1 leading-tight">
                  <span className="truncate text-[13px] font-medium text-primary">{nama}</span>
                  <span className="truncate text-[12px] text-tertiary">{email}</span>
                </div>
              </div>
              <p className="px-1.5 pb-1.5 text-[12px] leading-4 text-secondary">{peran}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/profil">
                <CircleUserRound aria-hidden="true" />
                Profil &amp; tanda tangan
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {/* `action` asli: tetap keluar walau ditekan sebelum hidrasi selesai. */}
            <form action="/api/auth/logout" method="post" onSubmit={logout}>
              <DropdownMenuItem
                asChild
                variant="destructive"
                onSelect={(event) => event.preventDefault()}
              >
                <button
                  type="submit"
                  data-testid="logout-submit"
                  disabled={keluar}
                  className="w-full"
                >
                  <LogOut aria-hidden="true" />
                  {keluar ? 'Keluar…' : 'Keluar'}
                </button>
              </DropdownMenuItem>
            </form>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export function AppSidebar({
  dhanaBuka,
  email,
  fakta,
  jumlahApproval,
  nama,
  onBukaDhana,
  onBukaPalet,
  roles,
}: AppSidebarProps) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  // Pindah halaman dari laci HP: laci menutup sendiri.
  useEffect(() => setOpenMobile(false), [pathname, setOpenMobile]);

  const daftar = useMemo(() => susunMenu(roles, fakta), [roles, fakta]);
  const bagian = useMemo(() => bagiMenu(daftar), [daftar]);
  const aktifHref = hrefAktif(pathname, daftar);
  const buat = useMemo(() => pilihanBuat(roles, fakta), [roles, fakta]);
  const inbox = kotakMasuk(roles, jumlahApproval);

  return (
    <Sidebar
      variant="inset"
      collapsible="icon"
      data-testid="sidebar-root"
      aria-label="Navigasi utama"
      role="navigation"
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center gap-1">
            <SidebarMenuButton
              asChild
              tooltip="HMIF Center"
              className="px-1.5 md:group-data-[collapsible=icon]:p-1!"
            >
              <Link href="/" aria-label="HMIF Center, ke Beranda">
                <Image
                  src="/logo-hmif.png"
                  alt=""
                  width={24}
                  height={24}
                  priority
                  className="size-6 shrink-0"
                />
                <span className="text-[15px] font-semibold tracking-[-0.01em] text-primary">
                  HMIF Center
                </span>
              </Link>
            </SidebarMenuButton>
            <Button
              variant="ghost"
              size="icon"
              className="size-10 shrink-0 md:hidden"
              aria-label="Tutup navigasi"
              onClick={() => setOpenMobile(false)}
            >
              <X aria-hidden="true" />
            </Button>
          </SidebarMenuItem>
        </SidebarMenu>
        <BarisCepat buat={buat} inbox={inbox} onBukaPalet={onBukaPalet} />
      </SidebarHeader>

      <SidebarContent aria-label="Menu aplikasi">
        {bagian.map((b, indeks) => {
          if (b.jenis === 'tunggal') {
            return (
              <SidebarGroup key={`tunggal-${b.grup[0]!.slug}`} className={cn(indeks > 0 && 'pt-0')}>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {b.grup.map((grup) => {
                      const Ikon = IKON[grup.ikon];
                      const nyala = grupAktif(pathname, grup, aktifHref);
                      return (
                        <SidebarMenuItem key={grup.slug}>
                          <SidebarMenuButton asChild isActive={nyala} tooltip={grup.label}>
                            <Link
                              href={grup.href}
                              data-testid={`sidebar-menu-${grup.slug}`}
                              data-mode={grup.mode}
                              aria-current={nyala ? 'page' : undefined}
                            >
                              <Ikon strokeWidth={1.75} aria-hidden="true" />
                              <span className="flex-1">{grup.label}</span>
                              {grup.mode === 'baca' ? (
                                <TandaBaca className="group-data-[collapsible=icon]:hidden" />
                              ) : null}
                            </Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            );
          }

          const { grup } = b;
          return (
            <SidebarGroup
              key={grup.slug}
              className="pt-0 group-data-[collapsible=icon]:border-t group-data-[collapsible=icon]:border-sidebar-border group-data-[collapsible=icon]:pt-2"
            >
              <SidebarGroupLabel asChild>
                <Link
                  href={grup.href}
                  data-testid={`sidebar-menu-${grup.slug}`}
                  data-mode={grup.mode}
                  className="justify-between gap-2 transition-colors duration-fast hover:text-primary motion-reduce:transition-none"
                >
                  <span className="truncate">{grup.label}</span>
                  {grup.mode === 'baca' ? <TandaBaca /> : null}
                </Link>
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {grup.items.map((sub) => {
                    const Ikon = IKON[sub.ikon];
                    const nyala = sub.href === aktifHref;
                    return (
                      <SidebarMenuItem key={sub.href}>
                        <SidebarMenuButton asChild isActive={nyala} tooltip={sub.label}>
                          <Link
                            href={sub.href}
                            data-testid={sub.testid ? `sidebar-sub-${sub.testid}` : undefined}
                            data-mode={sub.testid ? 'penuh' : undefined}
                            aria-current={nyala ? 'page' : undefined}
                          >
                            <Ikon strokeWidth={1.75} aria-hidden="true" />
                            <span>{sub.label}</span>
                          </Link>
                        </SidebarMenuButton>
                        {sub.badge ? <LencanaAngka nilai={jumlahApproval[sub.badge]} /> : null}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}

        <SidebarGroup className="mt-auto">
          <SidebarGroupLabel>Bantuan</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {BANTUAN.map((b) => {
                const nyala = pathname === b.href || pathname.startsWith(`${b.href}/`);
                return (
                  <SidebarMenuItem key={b.href}>
                    <SidebarMenuButton asChild isActive={nyala} tooltip={b.label}>
                      <Link
                        href={b.href}
                        data-testid={b.testid}
                        aria-current={nyala ? 'page' : undefined}
                      >
                        <b.ikon strokeWidth={1.75} aria-hidden="true" />
                        <span>{b.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
              {/* Dhana (ADR-060): tetap di pojok kiri bawah, di atas menu akun. */}
              <SidebarMenuItem>
                <SidebarMenuButton
                  data-testid="dhana-buka"
                  tooltip="Tanya Dhana"
                  title="Dhana - Your Knowledge Companion"
                  aria-haspopup="dialog"
                  aria-expanded={dhanaBuka}
                  onClick={onBukaDhana}
                >
                  <Sparkles
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="text-[var(--primary)]"
                  />
                  <span>Tanya Dhana</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <MenuPengguna email={email} nama={nama} roles={roles} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
