import { redirect } from 'next/navigation';

import { DaftarRapat } from '@/components/rapat/DaftarRapat';
import { konteksSaatIni } from '@/lib/auth/guard';
import { withServiceContext } from '@/lib/db/with-audit-context';
import { statusKuota } from '@/lib/rapat/aturan';
import { akhiriRapatBasi, daftarRapat, pemakaianBulanIni } from '@/lib/rapat/service';
import { KUOTA_TOLAK } from '@/lib/rapat/skema';
import { sfuSiap } from '@/lib/rapat/sfu';

export const dynamic = 'force-dynamic';

export default async function RapatPage() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');

  const { rapat, pemakaian } = await withServiceContext(async (tx) => {
    await akhiriRapatBasi(tx);
    return { rapat: await daftarRapat(tx, konteks.periodeId), pemakaian: await pemakaianBulanIni(tx) };
  });

  return (
    <main className="min-h-dvh bg-app p-4 text-primary sm:p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <DaftarRapat
          rapat={rapat}
          siap={sfuSiap()}
          bolehBuat={konteks.roles.length > 0}
          kuota={statusKuota(pemakaian)}
          pemakaian={konteks.roles.includes('ADMIN') ? { terpakai: pemakaian, batas: KUOTA_TOLAK } : null}
        />
      </div>
    </main>
  );
}
