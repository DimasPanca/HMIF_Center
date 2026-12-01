import type { Metadata } from 'next';
import Image from 'next/image';
import { Clock3 } from 'lucide-react';

import { FormBakat } from '@/components/departemen/mikat/FormBakat';
import { PilihFormPendataan } from '@/components/departemen/prestasi/PilihFormPendataan';
import { keadaanFormBakat } from '@/lib/departemen/mikat/bakat';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pendataan Minat dan Bakat - HMIF Center',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ angkatan?: string }>;
}

/** Form pendataan bakat publik (ADR-069). `?angkatan=2024` mengisi angkatan lebih dulu. */
export default async function HalamanBakat({ searchParams }: PageProps) {
  const [keadaan, q] = await Promise.all([keadaanFormBakat(), searchParams]);
  const tahun = Number(q.angkatan);
  const angkatanAwal =
    Number.isInteger(tahun) && tahun >= 2000 && tahun <= new Date().getFullYear() ? tahun : null;

  return (
    <main className="min-h-dvh bg-subtle px-4 py-6 text-primary sm:py-10">
      <div className="mx-auto w-full max-w-[40rem]">
        <div className="mb-4 flex items-center gap-2.5 px-1">
          <Image src="/logo-hmif.png" alt="" width={28} height={28} className="size-7" />
          <span className="text-[13px] leading-5 font-medium text-secondary">
            HMIF FT UNTIRTA · Pendataan
          </span>
        </div>
        <PilihFormPendataan aktif="bakat" />

        {keadaan.buka ? (
          <FormBakat angkatanAwal={angkatanAwal} />
        ) : (
          <div role="status" className="rounded-xl border border-default bg-panel p-6 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-subtle text-secondary">
              <Clock3 className="size-5" aria-hidden="true" />
            </div>
            <h1 className="mt-3 text-[20px] leading-7 font-semibold">Pendataan belum dibuka</h1>
            <p className="mx-auto mt-2 max-w-md text-[14px] leading-6 text-secondary">
              {keadaan.alasan}
            </p>
          </div>
        )}

        <p className="mt-6 px-1 text-center text-[12px] leading-5 text-tertiary">
          Data dipakai untuk menawarkan lomba, latihan, dan tim yang cocok. Tidak dibagikan ke pihak
          luar dan tidak diproses AI.
        </p>
      </div>
    </main>
  );
}
