import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { NotulensiForm } from '@/components/notulensi/NotulensiForm';
import { konteksSaatIni } from '@/lib/auth/guard';
import { can } from '@/lib/auth/permissions';
import { db } from '@/lib/db/client';
import { withServiceContext } from '@/lib/db/with-audit-context';
import { daftarPengurus, tujuanTulisNotulensi } from '@/lib/notulensi/service';
import { isianNotulensiDari, type IsianNotulensi } from '@/lib/rapat/notulensi';
import { hasilRapat } from '@/lib/rapat/service';
import { KODE_RAPAT } from '@/lib/rapat/skema';

export const dynamic = 'force-dynamic';

export default async function NotulensiBaruPage({ searchParams }: { searchParams: Promise<{ rapat?: string | string[] }> }) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  if (!can(konteks.roles, 'notulensi.create')) notFound();

  const [tujuan, departemen] = await Promise.all([
    tujuanTulisNotulensi(konteks),
    db.departemen.findMany({
      where: { is_active: true },
      select: { id: true, nama: true, kode: true },
      orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
    }),
  ]);
  const departemenTulis =
    tujuan.departemenIds === 'SEMUA' ? departemen : departemen.filter((d) => tujuan.departemenIds.includes(d.id));
  if (!tujuan.himpunan && departemenTulis.length === 0) notFound();

  // ADR-084: "Jadikan notulensi" dari hasil Rapat Daring mengisi form; tetap harus disimpan oleh notulis.
  const { rapat } = await searchParams;
  const kodeRapat = Array.isArray(rapat) ? rapat[0] : rapat;
  let isian: IsianNotulensi | undefined;
  if (kodeRapat && KODE_RAPAT.test(kodeRapat)) {
    const h = await withServiceContext((tx) => hasilRapat(tx, konteks, kodeRapat));
    if (h.ok) {
      const pengurus = await daftarPengurus(konteks, null);
      isian = isianNotulensiDari(h.nilai, pengurus.map((p) => ({ id: p.user_id, nama: p.nama_lengkap })));
    }
  }

  return (
    <main className="min-h-dvh bg-app p-4 text-primary sm:p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <header>
          <Link
            href="/sekretariat/notulensi"
            className="inline-flex items-center gap-1 text-[13px] text-secondary hover:text-primary"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Arsip notulensi
          </Link>
          <h1 className="mt-2 text-2xl font-semibold">Notulensi baru</h1>
        </header>
        <NotulensiForm
          awal={null}
          editable
          pilihanTujuan={{ himpunan: tujuan.himpunan, departemen: departemenTulis }}
          departemen={departemen}
          isian={isian}
        />
      </div>
    </main>
  );
}
