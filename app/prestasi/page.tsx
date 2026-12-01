import type { Metadata } from 'next';
import Image from 'next/image';

import { FormPrestasi } from '@/components/departemen/prestasi/FormPrestasi';
import { PilihFormPendataan } from '@/components/departemen/prestasi/PilihFormPendataan';

export const metadata: Metadata = {
  title: 'Pendataan Prestasi - HMIF Center',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

/** Form pendataan prestasi publik (ADR-077). Tautannya dibagikan dari Ruang Kominfo dan Ruang Internal. */
export default function HalamanPrestasi() {
  return (
    <main className="min-h-dvh bg-subtle px-4 py-6 text-primary sm:py-10">
      <div className="mx-auto w-full max-w-[40rem]">
        <div className="mb-4 flex items-center gap-2.5 px-1">
          <Image src="/logo-hmif.png" alt="" width={28} height={28} className="size-7" />
          <span className="text-[13px] leading-5 font-medium text-secondary">HMIF FT UNTIRTA · Pendataan</span>
        </div>
        <PilihFormPendataan aktif="prestasi" />
        <FormPrestasi />
        <p className="mt-6 px-1 text-center text-[12px] leading-5 text-tertiary">
          Data dipakai untuk konten apresiasi dan daftar mahasiswa berprestasi HMIF. Tidak dibagikan ke pihak luar dan
          tidak diproses AI. Foto dan sertifikat dikecilkan sebelum disimpan.
        </p>
      </div>
    </main>
  );
}
