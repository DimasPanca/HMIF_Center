/**
 * /gabung/[kode] — tamu tanpa akun bergabung ke Rapat Daring (ADR-084). Publik; pengurus yang sudah masuk
 * diarahkan ke ruang rapat biasa.
 */
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { RuangRapat } from '@/components/rapat/RuangRapat';
import { konteksSaatIni } from '@/lib/auth/guard';
import { withServiceContext } from '@/lib/db/with-audit-context';
import { rapatDariKode } from '@/lib/rapat/service';
import { KODE_RAPAT } from '@/lib/rapat/skema';
import { sfuPalsu, sfuSiap } from '@/lib/rapat/sfu';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Gabung rapat — HMIF Center', robots: { index: false } };

export default async function GabungRapatPage({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!KODE_RAPAT.test(kode)) notFound();
  const rapat = await withServiceContext((tx) => rapatDariKode(tx, kode));
  if (!rapat) notFound();
  const konteks = await konteksSaatIni();
  if (konteks?.sesi.isActive) redirect(`/rapat/${kode}`);
  return (
    <div className="flex min-h-dvh flex-col bg-app text-primary">
      <RuangRapat kode={kode} mode="tamu" siap={sfuSiap()} palsu={sfuPalsu()} namaSaya={null} judul={rapat.judul} selesai={rapat.status === 'SELESAI'} />
    </div>
  );
}
