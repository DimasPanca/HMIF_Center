import { notFound, redirect } from 'next/navigation';

import { HasilRapat } from '@/components/rapat/HasilRapat';
import { konteksSaatIni } from '@/lib/auth/guard';
import { can } from '@/lib/auth/permissions';
import { withServiceContext } from '@/lib/db/with-audit-context';
import { hasilRapat } from '@/lib/rapat/service';
import { KODE_RAPAT } from '@/lib/rapat/skema';

export const dynamic = 'force-dynamic';

export default async function HasilRapatPage({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!KODE_RAPAT.test(kode)) notFound();
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive) redirect('/login');
  const h = await withServiceContext((tx) => hasilRapat(tx, konteks, kode));
  if (!h.ok) {
    if (h.kode === 'TIDAK_DITEMUKAN') notFound();
    return (
      <main className="min-h-dvh bg-app p-4 text-primary sm:p-6">
        <p className="mx-auto max-w-3xl text-[14px] text-secondary">{h.pesan}</p>
      </main>
    );
  }
  return (
    <main className="min-h-dvh bg-app p-4 text-primary sm:p-6">
      <div className="mx-auto max-w-4xl space-y-5">
        <HasilRapat data={h.nilai} bolehNotulensi={can(konteks.roles, 'notulensi.create')} />
      </div>
    </main>
  );
}
