/**
 * /ganti-password — wajib dibuka setelah Admin mereset password (ADR-081). Layout dasbor
 * mengarahkan ke sini selama `kredensial.wajib_ganti` menyala; setelah diganti, kembali ke beranda.
 */
import type { Metadata } from 'next';
import Image from 'next/image';
import { redirect } from 'next/navigation';

import { GantiSandiCard } from '@/components/profil/GantiSandiCard';
import { sesiSaatIni } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Buat password baru - HMIF Center',
  robots: { index: false, follow: false },
};

export default async function GantiPasswordPage() {
  const sesi = await sesiSaatIni();
  if (!sesi?.isActive) redirect('/login');
  if (!sesi.wajibGantiSandi) redirect('/');

  return (
    <main className="flex min-h-dvh items-center justify-center bg-app px-4 py-10 text-primary">
      <div className="w-full max-w-[32rem]">
        <Image src="/logo-hmif.png" alt="Logo HMIF Fakultas Teknik UNTIRTA" width={56} height={56} priority />
        <p className="mt-6 mb-4 text-[11px] leading-4 font-semibold tracking-[0.14em] text-secondary uppercase">
          HMIF Center · {sesi.namaLengkap}
        </p>
        <GantiSandiCard wajib />
      </div>
    </main>
  );
}
