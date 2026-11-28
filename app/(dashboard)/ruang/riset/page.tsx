import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldOff } from 'lucide-react';

import { PanelFgd } from '@/components/departemen/rnd/PanelFgd';
import { PanelMentoring } from '@/components/departemen/rnd/PanelMentoring';
import { PanelPenyelenggara } from '@/components/departemen/rnd/PanelPenyelenggara';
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
import { daftarPenyelenggara, daftarTopik, umpanFgd } from '@/lib/departemen/rnd/fgd';
import { daftarKandidat, daftarMentoring } from '@/lib/departemen/rnd/mentoring';
import { cn } from '@/lib/utils';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const dynamic = 'force-dynamic';

type Tab = 'mentoring' | 'fgd' | 'penyelenggara';

const TAB: { kunci: Tab; label: string; deskripsi: string }[] = [
  {
    kunci: 'mentoring',
    label: 'Mentoring Lomba',
    deskripsi: 'Satu lomba teknologi nasional per bulan, tenggat minimal H-15',
  },
  { kunci: 'fgd', label: 'Topik FGD', deskripsi: 'Usulan topik forum dari isu teknologi terbaru' },
  {
    kunci: 'penyelenggara',
    label: 'Penyelenggara Tepercaya',
    deskripsi: 'Penyelenggara lomba bergengsi yang diprioritaskan',
  },
];

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

/** Ruang Departemen Riset and Development (ADR-071, docs/ai/FITUR_DEPARTEMEN.md § RnD). */
export default async function RuangRiset({ searchParams }: PageProps) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  const subjek = await subjekDari(konteks);
  const q = await searchParams;

  if (!bacaRuang(subjek, 'RND')) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <Empty className="max-w-md border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldOff aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Ruang ini khusus Departemen RnD</EmptyTitle>
            <EmptyDescription>
              Ruang Departemen dibuka untuk pengurus departemennya, Ketua, dan Wakil.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }

  const tab = (TAB.find((t) => t.kunci === q.tab) ?? TAB[0]!).kunci;
  const bolehTulis = anggotaDept(subjek, 'RND');

  let isi: React.ReactNode;
  if (tab === 'mentoring') {
    const [kandidat, riwayat] = await Promise.all([
      daftarKandidat(konteks),
      daftarMentoring(konteks),
    ]);
    isi = (
      <PanelMentoring
        kandidat={kandidat ?? []}
        riwayat={riwayat ?? []}
        bulanIni={tanggalHariIniJakarta().slice(0, 7)}
        bolehTulis={bolehTulis}
      />
    );
  } else if (tab === 'fgd') {
    const [umpan, topik] = await Promise.all([umpanFgd(konteks), daftarTopik(konteks)]);
    isi = (
      <PanelFgd
        berita={umpan?.berita ?? []}
        sumberGagal={umpan?.sumberGagal ?? []}
        topik={topik ?? []}
        bolehTulis={bolehTulis}
      />
    );
  } else {
    isi = <PanelPenyelenggara data={await daftarPenyelenggara(konteks)} bolehTulis={bolehTulis} />;
  }

  const aktif = TAB.find((t) => t.kunci === tab)!;

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-5 p-4 text-primary md:p-6">
      <PageHeader judul="Ruang RnD" deskripsi={aktif.deskripsi} />
      <nav
        aria-label="Bagian Ruang RnD"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-default px-1"
      >
        {TAB.map((t) => (
          <Link
            key={t.kunci}
            href={`/ruang/riset?tab=${t.kunci}`}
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
