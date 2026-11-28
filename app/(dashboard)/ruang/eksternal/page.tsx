import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FilePenLine, ShieldOff } from 'lucide-react';

import { PanelArsip } from '@/components/departemen/eksternal/PanelArsip';
import { PanelMitra } from '@/components/departemen/eksternal/PanelMitra';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { konteksSaatIni } from '@/lib/auth/guard';
import { anggotaDept, bacaRuang } from '@/lib/departemen/akses';
import { daftarArsip } from '@/lib/departemen/eksternal/arsip';
import { daftarMitra } from '@/lib/departemen/eksternal/mitra';
import { subjekDari } from '@/lib/departemen/konteks';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

type Tab = 'perusahaan' | 'sponsor' | 'arsip' | 'buat';

const TAB: { kunci: Tab; label: string; deskripsi: string }[] = [
  {
    kunci: 'perusahaan',
    label: 'Perusahaan',
    deskripsi: 'Riwayat kunjungan dan rekomendasi company visit',
  },
  {
    kunci: 'sponsor',
    label: 'Rekomendasi Sponsor',
    deskripsi: 'Calon sponsor dengan bukti kampus yang pernah disponsori',
  },
  {
    kunci: 'arsip',
    label: 'Arsip Proposal',
    deskripsi: 'Proposal sponsor, studi banding, dan company visit',
  },
  {
    kunci: 'buat',
    label: 'Buat Proposal',
    deskripsi: 'Proposal dari isian, tanpa mengetik di Word',
  },
];

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

/** Ruang Departemen Eksternal (ADR-067, docs/ai/FITUR_DEPARTEMEN.md § Eksternal). */
export default async function RuangEksternal({ searchParams }: PageProps) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  const subjek = await subjekDari(konteks);
  const q = await searchParams;

  if (!bacaRuang(subjek, 'EKS')) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <Empty className="max-w-md border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShieldOff aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Ruang ini khusus Departemen Eksternal</EmptyTitle>
            <EmptyDescription>
              Ruang Departemen dibuka untuk pengurus departemennya, Ketua, dan Wakil.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>
    );
  }

  const tab = (TAB.find((t) => t.kunci === q.tab) ?? TAB[0]!).kunci;
  const bolehTulis = anggotaDept(subjek, 'EKS');

  let isi: React.ReactNode;
  if (tab === 'perusahaan' || tab === 'sponsor') {
    const data = (await daftarMitra(konteks)) ?? [];
    isi = (
      <PanelMitra
        data={data}
        mode={tab === 'sponsor' ? 'SPONSOR' : 'COMVIS'}
        bolehTulis={bolehTulis}
      />
    );
  } else if (tab === 'arsip') {
    isi = <PanelArsip data={(await daftarArsip(konteks)) ?? []} bolehTulis={bolehTulis} />;
  } else {
    isi = (
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Jenis proposal">
        {['Proposal Sponsor', 'Proposal Studi Banding', 'Proposal Company Visit'].map((judul) => (
          <article
            key={judul}
            className="flex flex-col gap-3 rounded-xl border border-default bg-panel p-4"
          >
            <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-secondary">
              <FilePenLine className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-primary">{judul}</h2>
              <p className="mt-1 text-[13px] leading-5 text-secondary">
                Isi beberapa kolom (tujuan, acara, kebutuhan, kontak), lalu dokumen Word tersusun
                otomatis.
              </p>
            </div>
            <Badge variant="outline" tone="warning" className="mt-auto w-fit">
              Menunggu contoh dokumen
            </Badge>
          </article>
        ))}
        <p className="text-[13px] leading-5 text-secondary sm:col-span-3">
          Generator ini menunggu contoh proposal Word dari pemilik. Begitu contohnya ada, formatnya
          dipetakan seperti generator LPJ, TOR, dan proposal acara yang sudah berjalan. Sementara
          itu, simpan proposal yang ada di{' '}
          <Link href="/ruang/eksternal?tab=arsip" className="font-medium text-link hover:underline">
            Arsip Proposal
          </Link>
          .
        </p>
      </section>
    );
  }

  const aktif = TAB.find((t) => t.kunci === tab)!;

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-5 p-4 text-primary md:p-6">
      <PageHeader judul="Ruang Eksternal" deskripsi={aktif.deskripsi} />
      <nav
        aria-label="Bagian Ruang Eksternal"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-default px-1"
      >
        {TAB.map((t) => (
          <Link
            key={t.kunci}
            href={`/ruang/eksternal?tab=${t.kunci}`}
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
