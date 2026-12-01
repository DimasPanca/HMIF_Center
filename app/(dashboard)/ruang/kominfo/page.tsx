import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldOff } from 'lucide-react';

import { GaleriAset } from '@/components/departemen/kominfo/GaleriAset';
import { PanelKalender } from '@/components/departemen/kominfo/PanelKalender';
import { PanelKonten } from '@/components/departemen/kominfo/PanelKonten';
import { PanelApresiasi } from '@/components/departemen/prestasi/PanelApresiasi';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { konteksSaatIni } from '@/lib/auth/guard';
import { anggotaDept, bacaRuang } from '@/lib/departemen/akses';
import { daftarAset } from '@/lib/departemen/kominfo/aset';
import { daftarHariPenting } from '@/lib/departemen/kominfo/kalender';
import { daftarIde, umpanTeknologi } from '@/lib/departemen/kominfo/konten';
import { subjekDari } from '@/lib/departemen/konteks';
import { daftarPrestasi } from '@/lib/departemen/prestasi/prestasi';
import { cn } from '@/lib/utils';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const dynamic = 'force-dynamic';

type Tab = 'konten' | 'kalender' | 'apresiasi' | 'aset';

const TAB: { kunci: Tab; label: string; deskripsi: string }[] = [
  {
    kunci: 'konten',
    label: 'Ide Konten',
    deskripsi: 'Berita teknologi terbaru sampai jadwal tayang',
  },
  {
    kunci: 'kalender',
    label: 'Kalender',
    deskripsi: 'Hari penting dan konten terjadwal per bulan',
  },
  {
    kunci: 'apresiasi',
    label: 'Apresiasi Prestasi',
    deskripsi: 'Prestasi dari form pendataan; setiap isian menjadi tugas desain apresiasi',
  },
  {
    kunci: 'aset',
    label: 'Aset',
    deskripsi: 'Logo dan palet resmi; semua pengurus bisa mengunduh',
  },
];

interface PageProps {
  searchParams: Promise<{ tab?: string; bulan?: string }>;
}

/** Ruang Departemen Kominfo (ADR-070, docs/ai/FITUR_DEPARTEMEN.md § Kominfo). */
export default async function RuangKominfo({ searchParams }: PageProps) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  const subjek = await subjekDari(konteks);
  const q = await searchParams;

  if (!bacaRuang(subjek, 'KOMINFO')) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <Empty className="max-w-md border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldOff aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Ruang ini khusus Departemen Kominfo</EmptyTitle>
            <EmptyDescription>
              Ruang Departemen dibuka untuk pengurus departemennya, Ketua, dan Wakil. Aset desain
              bisa diunduh semua pengurus di menu Aset desain.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }

  const tab = (TAB.find((t) => t.kunci === q.tab) ?? TAB[0]!).kunci;
  const bolehTulis = anggotaDept(subjek, 'KOMINFO');
  const hariIni = tanggalHariIniJakarta();
  const bulan = /^\d{4}-\d{2}$/.test(q.bulan ?? '') ? q.bulan! : hariIni.slice(0, 7);

  let isi: React.ReactNode;
  if (tab === 'konten') {
    const [umpan, ide] = await Promise.all([umpanTeknologi(konteks), daftarIde(konteks)]);
    isi = (
      <PanelKonten
        berita={umpan?.berita ?? []}
        sumberGagal={umpan?.sumberGagal ?? []}
        ide={ide ?? []}
        bolehTulis={bolehTulis}
      />
    );
  } else if (tab === 'kalender') {
    const [hari, ide] = await Promise.all([daftarHariPenting(konteks), daftarIde(konteks)]);
    isi = (
      <PanelKalender
        data={hari}
        ide={ide ?? []}
        bulan={bulan}
        hariIni={hariIni}
        bolehTulis={bolehTulis}
      />
    );
  } else if (tab === 'apresiasi') {
    isi = <PanelApresiasi data={(await daftarPrestasi(konteks)) ?? []} bolehTulis={bolehTulis} />;
  } else {
    isi = <GaleriAset data={await daftarAset(konteks)} bolehTulis={bolehTulis} />;
  }

  const aktif = TAB.find((t) => t.kunci === tab)!;

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-5 p-4 text-primary md:p-6">
      <PageHeader judul="Ruang Kominfo" deskripsi={aktif.deskripsi} />
      <nav
        aria-label="Bagian Ruang Kominfo"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-default px-1"
      >
        {TAB.map((t) => (
          <Link
            key={t.kunci}
            href={`/ruang/kominfo?tab=${t.kunci}`}
            aria-current={t.kunci === tab ? 'page' : undefined}
            data-testid={`ruang-tab-${t.kunci}`}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2 text-[14px] font-medium whitespace-nowrap transition-colors duration-fast motion-reduce:transition-none',
              t.kunci === tab
                ? 'border-[var(--primary)] text-primary'
                : 'border-transparent text-secondary hover:text-primary',
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {isi}
    </main>
  );
}
