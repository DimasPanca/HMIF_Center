import { notFound, redirect } from 'next/navigation';

import { konteksSaatIni } from '@/lib/auth/guard';
import { bacaRuang, SLUG_DEPT } from '@/lib/departemen/akses';
import { subjekDari } from '@/lib/departemen/konteks';
import { RUANG_SIAP } from '@/lib/navigasi/menu';

export const dynamic = 'force-dynamic';

/** `/ruang` → ruang pertama yang boleh dibuka pengguna. */
export default async function RuangIndeks() {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId) redirect('/login');
  const subjek = await subjekDari(konteks);
  const pertama = RUANG_SIAP.find((r) => bacaRuang(subjek, r.kode));
  if (!pertama) notFound();
  redirect(`/ruang/${SLUG_DEPT[pertama.kode]}`);
}
