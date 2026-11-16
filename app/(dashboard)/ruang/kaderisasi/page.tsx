import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldOff } from 'lucide-react';

import { PanelEvaluasiProker } from '@/components/departemen/kaderisasi/PanelEvaluasiProker';
import { PanelIsu } from '@/components/departemen/kaderisasi/PanelIsu';
import { PanelKajian } from '@/components/departemen/kaderisasi/PanelKajian';
import { PanelMahasiswa } from '@/components/departemen/kaderisasi/PanelMahasiswa';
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
import { rekapEvaluasiProker } from '@/lib/departemen/kaderisasi/evaluasi-proker';
import { daftarBahanIsu, umpanIsu } from '@/lib/departemen/kaderisasi/isu';
import { daftarFormKajian, daftarKajian } from '@/lib/departemen/kaderisasi/kajian';
import { daftarMahasiswa } from '@/lib/departemen/kaderisasi/mahasiswa';
import { subjekDari } from '@/lib/departemen/konteks';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

type Tab = 'kajian' | 'isu' | 'evaluasi' | 'mahasiswa';

const TAB: { kunci: Tab; label: string; deskripsi: string }[] = [
  { kunci: 'kajian', label: 'Arsip Kajian', deskripsi: 'Naskah kajian dan survei pendapat KBM' },
  {
    kunci: 'isu',
    label: 'Isu Nasional',
    deskripsi: 'Berita nasional terbaru sebagai bahan kajian',
  },
  {
    kunci: 'evaluasi',
    label: 'Evaluasi Proker',
    deskripsi: 'Rekap form evaluasi KT1, LK, dan proker Kaderisasi lainnya',
  },
  { kunci: 'mahasiswa', label: 'Data Mahasiswa', deskripsi: 'Mahasiswa Informatika per angkatan' },
];

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

/** Ruang Departemen Kaderisasi (ADR-068, docs/ai/FITUR_DEPARTEMEN.md § Kaderisasi). */
export default async function RuangKaderisasi({ searchParams }: PageProps) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  const subjek = await subjekDari(konteks);
  const q = await searchParams;

  if (!bacaRuang(subjek, 'KAD')) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <Empty className="max-w-md border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldOff aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Ruang ini khusus Departemen Kaderisasi</EmptyTitle>
            <EmptyDescription>
              Ruang Departemen dibuka untuk pengurus departemennya, Ketua, dan Wakil.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }

  const tab = (TAB.find((t) => t.kunci === q.tab) ?? TAB[0]!).kunci;
  const bolehTulis = anggotaDept(subjek, 'KAD');

  let isi: React.ReactNode;
  if (tab === 'kajian') {
    const [data, form] = await Promise.all([daftarKajian(konteks), daftarFormKajian(konteks)]);
    isi = <PanelKajian data={data ?? []} form={form ?? []} bolehTulis={bolehTulis} />;
  } else if (tab === 'isu') {
    const [umpan, bahan] = await Promise.all([umpanIsu(konteks), daftarBahanIsu(konteks)]);
    isi = (
      <PanelIsu
        berita={umpan?.berita ?? []}
        sumberGagal={umpan?.sumberGagal ?? []}
        bahan={bahan ?? []}
        bolehTulis={bolehTulis}
      />
    );
  } else if (tab === 'evaluasi') {
    isi = <PanelEvaluasiProker data={(await rekapEvaluasiProker(konteks)) ?? []} />;
  } else {
    const m = await daftarMahasiswa(konteks);
    isi = (
      <PanelMahasiswa
        data={m?.data ?? []}
        ringkas={m?.ringkas ?? { total: 0, perAngkatan: [] }}
        bolehTulis={bolehTulis}
      />
    );
  }

  const aktif = TAB.find((t) => t.kunci === tab)!;

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-5 p-4 text-primary md:p-6">
      <PageHeader judul="Ruang Kaderisasi" deskripsi={aktif.deskripsi} />
      <nav
        aria-label="Bagian Ruang Kaderisasi"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-default px-1"
      >
        {TAB.map((t) => (
          <Link
            key={t.kunci}
            href={`/ruang/kaderisasi?tab=${t.kunci}`}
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
