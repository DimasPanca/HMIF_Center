import type { Metadata } from 'next';
import Image from 'next/image';
import { Clock3 } from 'lucide-react';

import { FormAspirasi } from '@/components/departemen/internal/FormAspirasi';
import { keadaanFormAspirasi } from '@/lib/departemen/internal/aspirasi';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Aspirasi KBM Informatika - HMIF Center',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

/** Form aspirasi publik (ADR-066): anonim, tanpa akun. */
export default async function HalamanAspirasi() {
  const keadaan = await keadaanFormAspirasi();

  return (
    <main className="min-h-dvh bg-subtle px-4 py-6 text-primary sm:py-10">
      <div className="mx-auto w-full max-w-[40rem]">
        <div className="mb-4 flex items-center gap-2.5 px-1">
          <Image src="/logo-hmif.png" alt="" width={28} height={28} className="size-7" />
          <span className="text-[13px] leading-5 font-medium text-secondary">
            HMIF FT UNTIRTA · Departemen Internal
          </span>
        </div>

        {keadaan.buka ? (
          <FormAspirasi />
        ) : (
          <div role="status" className="rounded-xl border border-default bg-panel p-6 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-subtle text-secondary">
              <Clock3 className="size-5" aria-hidden="true" />
            </div>
            <h1 className="mt-3 text-[20px] leading-7 font-semibold">Aspirasi belum dibuka</h1>
            <p className="mx-auto mt-2 max-w-md text-[14px] leading-6 text-secondary">
              {keadaan.alasan}
            </p>
          </div>
        )}

        <p className="mt-6 px-1 text-center text-[12px] leading-5 text-tertiary">
          Aspirasi Anda hanya dibaca Kepala Departemen Internal dan Ketua Himpunan. Kami tidak
          menyimpan akun, alamat IP, atau perangkat pengirim.
        </p>
      </div>
    </main>
  );
}
