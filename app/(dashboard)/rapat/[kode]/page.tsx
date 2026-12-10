import { notFound, redirect } from 'next/navigation';

import { RuangRapat } from '@/components/rapat/RuangRapat';
import { konteksSaatIni } from '@/lib/auth/guard';
import { withServiceContext } from '@/lib/db/with-audit-context';
import { rapatDariKode } from '@/lib/rapat/service';
import { KODE_RAPAT } from '@/lib/rapat/skema';
import { sfuPalsu, sfuSiap } from '@/lib/rapat/sfu';

export const dynamic = 'force-dynamic';

export default async function RuangRapatPage({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!KODE_RAPAT.test(kode)) notFound();
  const rapat = await withServiceContext((tx) => rapatDariKode(tx, kode));
  if (!rapat) notFound();
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive) redirect('/login');
  return <RuangRapat kode={kode} mode="pengurus" siap={sfuSiap()} palsu={sfuPalsu()} namaSaya={konteks.sesi.namaLengkap} judul={rapat.judul} selesai={rapat.status === 'SELESAI'} />;
}
