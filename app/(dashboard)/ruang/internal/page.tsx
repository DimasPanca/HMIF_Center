import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldOff } from 'lucide-react';

import { PanelAspirasi } from '@/components/departemen/internal/PanelAspirasi';
import { PanelEvaluasi } from '@/components/departemen/internal/PanelEvaluasi';
import { PanelWisudawan } from '@/components/departemen/internal/PanelWisudawan';
import { PanelLomba } from '@/components/departemen/PanelLomba';
import { PanelBerprestasi } from '@/components/departemen/prestasi/PanelBerprestasi';
import { PageHeader } from '@/components/layout/PageHeader';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { konteksSaatIni } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import { anggotaDept, bacaAspirasi, bacaRuang } from '@/lib/departemen/akses';
import { daftarAspirasi, pembacaAspirasi } from '@/lib/departemen/internal/aspirasi';
import { daftarEvaluasi } from '@/lib/departemen/internal/evaluasi';
import { daftarWisudawan } from '@/lib/departemen/internal/wisudawan';
import { subjekDari } from '@/lib/departemen/konteks';
import { bolehTulisLomba, daftarLomba } from '@/lib/departemen/lomba';
import { daftarPrestasi } from '@/lib/departemen/prestasi/prestasi';
import { cn } from '@/lib/utils';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const dynamic = 'force-dynamic';

type Tab = 'aspirasi' | 'evaluasi' | 'lomba' | 'berprestasi' | 'wisudawan';

const TAB: { kunci: Tab; label: string; deskripsi: string }[] = [
  {
    kunci: 'aspirasi',
    label: 'Data Aspirasi',
    deskripsi: 'Aspirasi KBM Informatika dari form anonim',
  },
  { kunci: 'evaluasi', label: 'Evaluasi Rapat', deskripsi: 'Catatan evaluasi rapat departemen' },
  {
    kunci: 'lomba',
    label: 'Informasi Lomba',
    deskripsi: 'Lomba akademik untuk mahasiswa: cari, saring per jenis, lalu ekspor ke Excel',
  },
  {
    kunci: 'berprestasi',
    label: 'Mahasiswa Berprestasi',
    deskripsi:
      'List data mahasiswa berprestasi HMIF FT Untirta, dari form prestasi dan impor Excel',
  },
  {
    kunci: 'wisudawan',
    label: 'Wisudawan',
    deskripsi: 'Daftar wisudawan per gelombang untuk penjemputan',
  },
];

interface PageProps {
  searchParams: Promise<{ tab?: string; bulan?: string }>;
}

/** Ruang Departemen Internal (ADR-066, docs/ai/FITUR_DEPARTEMEN.md § Internal). */
export default async function RuangInternal({ searchParams }: PageProps) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  const subjek = await subjekDari(konteks);
  const q = await searchParams;

  if (!bacaRuang(subjek, 'INT')) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <Empty className="max-w-md border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldOff aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Ruang ini khusus Departemen Internal</EmptyTitle>
            <EmptyDescription>
              Ruang Departemen dibuka untuk pengurus departemennya, Ketua, dan Wakil.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }

  const bolehAspirasi = bacaAspirasi(subjek);
  const tabTerlihat = TAB.filter((t) => t.kunci !== 'aspirasi' || bolehAspirasi);
  const tab = (tabTerlihat.find((t) => t.kunci === q.tab) ?? tabTerlihat[0]!).kunci;
  const anggota = anggotaDept(subjek, 'INT');
  const hariIni = tanggalHariIniJakarta();
  // Tanpa ?bulan= → tampilan "Mendatang" (semua lomba yang masih buka).
  const bulan = /^\d{4}-\d{2}$/.test(q.bulan ?? '') ? q.bulan! : null;

  let isi: React.ReactNode = null;
  if (tab === 'aspirasi') {
    const [data, pembaca] = await Promise.all([
      daftarAspirasi(konteks, konteks.periodeId),
      pembacaAspirasi(konteks.periodeId),
    ]);
    isi = <PanelAspirasi data={data ?? []} pembaca={pembaca} />;
  } else if (tab === 'evaluasi') {
    const [data, departemen] = await Promise.all([
      daftarEvaluasi(konteks, konteks.periodeId),
      db.departemen.findMany({
        where: { is_active: true },
        select: { id: true, nama: true },
        orderBy: { urutan: 'asc' },
      }),
    ]);
    isi = <PanelEvaluasi data={data ?? []} departemen={departemen} bolehTulis={anggota} />;
  } else if (tab === 'lomba') {
    const data = await daftarLomba(
      konteks.periodeId,
      'AKADEMIK',
      bulan,
      bulan ? { tanpaTenggat: true } : { mendatang: hariIni },
    );
    isi = (
      <PanelLomba
        jenis="AKADEMIK"
        data={data}
        bulan={bulan}
        hariIni={hariIni}
        bolehTulis={bolehTulisLomba(subjek, 'AKADEMIK')}
        dasarHref="/ruang/internal?tab=lomba"
      />
    );
  } else if (tab === 'berprestasi') {
    isi = <PanelBerprestasi data={(await daftarPrestasi(konteks)) ?? []} bolehTulis={anggota} />;
  } else {
    const data = await daftarWisudawan(konteks, konteks.periodeId);
    isi = <PanelWisudawan data={data ?? []} bolehTulis={anggota} />;
  }

  const aktif = TAB.find((t) => t.kunci === tab)!;

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-5 p-4 text-primary md:p-6">
      <PageHeader judul="Ruang Internal" deskripsi={aktif.deskripsi} />
      <nav
        aria-label="Bagian Ruang Internal"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-default px-1"
      >
        {tabTerlihat.map((t) => (
          <Link
            key={t.kunci}
            href={`/ruang/internal?tab=${t.kunci}`}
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
