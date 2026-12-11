import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldOff } from 'lucide-react';

import { PanelBakat } from '@/components/departemen/mikat/PanelBakat';
import { PanelLomba } from '@/components/departemen/PanelLomba';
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
import { subjekDari } from '@/lib/departemen/konteks';
import { bolehTulisLomba, daftarLomba } from '@/lib/departemen/lomba';
import { daftarBakat } from '@/lib/departemen/mikat/bakat';
import { cn } from '@/lib/utils';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const dynamic = 'force-dynamic';

type Tab = 'lomba' | 'bakat';

const TAB: { kunci: Tab; label: string; deskripsi: string }[] = [
  {
    kunci: 'lomba',
    label: 'Lomba Non-Akademik',
    deskripsi: 'Olahraga, seni, e-sport, fotografi, dan desain di Banten, per bulan',
  },
  {
    kunci: 'bakat',
    label: 'Data Bakat',
    deskripsi: 'Isian form bakat per angkatan dan tindak lanjutnya',
  },
];

interface PageProps {
  searchParams: Promise<{ tab?: string; bulan?: string }>;
}

/** Ruang Departemen Minat dan Bakat (ADR-069, docs/ai/FITUR_DEPARTEMEN.md § Minat dan Bakat). */
export default async function RuangMinatBakat({ searchParams }: PageProps) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  const subjek = await subjekDari(konteks);
  const q = await searchParams;

  if (!bacaRuang(subjek, 'MIKAT')) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <Empty className="max-w-md border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldOff aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Ruang ini khusus Departemen Minat dan Bakat</EmptyTitle>
            <EmptyDescription>
              Ruang Departemen dibuka untuk pengurus departemennya, Ketua, dan Wakil.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }

  const tab = (TAB.find((t) => t.kunci === q.tab) ?? TAB[0]!).kunci;
  const hariIni = tanggalHariIniJakarta();
  // Tanpa ?bulan= → tampilan "Mendatang" (semua lomba yang masih buka).
  const bulan = /^\d{4}-\d{2}$/.test(q.bulan ?? '') ? q.bulan! : null;

  const isi =
    tab === 'lomba' ? (
      <PanelLomba
        jenis="NON_AKADEMIK"
        data={await daftarLomba(
          konteks.periodeId,
          'NON_AKADEMIK',
          bulan,
          bulan ? { tanpaTenggat: true } : { mendatang: hariIni },
        )}
        bulan={bulan}
        hariIni={hariIni}
        bolehTulis={bolehTulisLomba(subjek, 'NON_AKADEMIK')}
        dasarHref="/ruang/minat-bakat?tab=lomba"
      />
    ) : (
      <PanelBakat
        data={(await daftarBakat(konteks)) ?? []}
        bolehTulis={anggotaDept(subjek, 'MIKAT')}
      />
    );

  const aktif = TAB.find((t) => t.kunci === tab)!;

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-5 p-4 text-primary md:p-6">
      <PageHeader judul="Ruang Minat dan Bakat" deskripsi={aktif.deskripsi} />
      <nav
        aria-label="Bagian Ruang Minat dan Bakat"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-default px-1"
      >
        {TAB.map((t) => (
          <Link
            key={t.kunci}
            href={`/ruang/minat-bakat?tab=${t.kunci}`}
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
