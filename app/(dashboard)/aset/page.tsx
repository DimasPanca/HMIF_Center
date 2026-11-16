import { redirect } from 'next/navigation';

import { GaleriAset } from '@/components/departemen/kominfo/GaleriAset';
import { PageHeader } from '@/components/layout/PageHeader';
import { konteksSaatIni } from '@/lib/auth/guard';
import { anggotaDept } from '@/lib/departemen/akses';
import { daftarAset } from '@/lib/departemen/kominfo/aset';
import { subjekDari } from '@/lib/departemen/konteks';

export const dynamic = 'force-dynamic';

/** Aset desain untuk semua pengurus (ADR-070): unduh logo, salin kode warna palet. */
export default async function HalamanAset() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  const [data, subjek] = await Promise.all([daftarAset(konteks), subjekDari(konteks)]);

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-5 p-4 text-primary md:p-6">
      <PageHeader
        judul="Aset desain"
        deskripsi="Logo dan palet warna resmi dari Departemen Kominfo. Pakai versi di sini supaya desain seragam."
      />
      <GaleriAset data={data} bolehTulis={anggotaDept(subjek, 'KOMINFO')} />
    </main>
  );
}
