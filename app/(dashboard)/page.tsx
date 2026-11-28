import { Suspense } from 'react';
import { redirect } from 'next/navigation';

import {
  BagianAktivitas,
  BagianDaftarKerja,
  BagianKendalaKritis,
  BagianRingkasan,
} from '@/components/dashboard/BagianBeranda';
import { DaftarKerjaSkeleton } from '@/components/dashboard/DaftarKerja';
import { GrafikAktivitasSkeleton } from '@/components/dashboard/GrafikAktivitas';
import { KartuRingkasanSkeleton } from '@/components/dashboard/KartuRingkasan';
import { PantauKendalaKritis } from '@/components/dashboard/PantauKendalaKritis';
import { MasterGantt } from '@/components/gantt/MasterGantt';
import { PageHeader } from '@/components/layout/PageHeader';
import { konteksSaatIni } from '@/lib/auth/guard';
import { labelPeran } from '@/lib/auth/label-peran';
import { formatTanggalPanjang, tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const dynamic = 'force-dynamic';

/** Peran yang melihat kendala Kritis/lintas (T-082 #4). */
const PEMANTAU_KRITIS = new Set<string>(['KETUA', 'WAKIL', 'BPH', 'ADMIN']);

/**
 * Beranda v3 (ADR-065): susunan blok shadcn `dashboard-01`. Kartu ringkasan, grafik, lalu daftar
 * kerja bertab, semuanya dari data peran pengguna. Kalender bersama tetap di bawah (ADR-039).
 */
export default async function BerandaPage() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');

  return (
    <main className="@container/main flex flex-1 flex-col gap-4 py-4 text-primary md:gap-6 md:py-6">
      <PageHeader
        className="px-4 lg:px-6"
        judul={`Halo, ${konteks.sesi.namaLengkap.split(' ')[0]}`}
        deskripsi={`${formatTanggalPanjang(tanggalHariIniJakarta())} · ${labelPeran(konteks.roles)}`}
      />

      {konteks.roles.some((r) => PEMANTAU_KRITIS.has(r)) ? (
        <PantauKendalaKritis
          periodeId={konteks.periodeId}
          supabaseUrl={process.env.NEXT_PUBLIC_SUPABASE_URL ?? null}
          supabaseKey={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? null}
        />
      ) : null}

      <div data-testid="dashboard" className="flex flex-col gap-4 md:gap-6">
        <Suspense fallback={<KartuRingkasanSkeleton />}>
          <BagianRingkasan konteks={konteks} />
        </Suspense>

        <Suspense fallback={null}>
          <BagianKendalaKritis konteks={konteks} />
        </Suspense>

        <div className="px-4 lg:px-6">
          <Suspense fallback={<GrafikAktivitasSkeleton />}>
            <BagianAktivitas konteks={konteks} />
          </Suspense>
        </div>

        <Suspense fallback={<DaftarKerjaSkeleton />}>
          <BagianDaftarKerja konteks={konteks} />
        </Suspense>
      </div>

      {/* ADR-039: kalender bersama di bawah panel peran. Yang perlu ditindak tampil lebih dulu. */}
      <div className="px-4 lg:px-6">
        <MasterGantt
          key={konteks.periodeId}
          periodeId={konteks.periodeId}
          supabaseUrl={process.env.NEXT_PUBLIC_SUPABASE_URL ?? null}
          supabaseKey={process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? null}
        />
      </div>
    </main>
  );
}
