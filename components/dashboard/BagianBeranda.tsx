/**
 * Bagian-bagian Beranda yang memuat datanya sendiri (server component), supaya tiap bagian bisa
 * tampil begitu siap lewat `<Suspense>` tanpa menunggu yang lain.
 */

import { cache } from 'react';

import { muatPanel } from '@/app/api/dashboard/data';
import { muatAktivitas, muatRingkasan } from '@/app/api/dashboard/ringkasan';
import type { Konteks } from '@/lib/auth/guard';
import { konteksDeadline } from '@/lib/deadline-config';

import { DaftarKerja } from './DaftarKerja';
import { GrafikAktivitas } from './GrafikAktivitas';
import { KartuRingkasan } from './KartuRingkasan';
import { StripKendalaKritis } from './StripKendalaKritis';
import { susunKerja } from './susun-kerja';
import { panelUntukPeran } from './types';

/** Kartu semua panel pengguna, sekali per permintaan (dipakai strip kritis dan daftar kerja). */
const muatSusunan = cache(async (konteks: Konteks) => {
  const panel = panelUntukPeran(konteks.roles);
  const hasil = await Promise.all(panel.map((nama) => muatPanel(nama, konteks)));
  return susunKerja(hasil.flat(), konteks.roles);
});

export async function BagianRingkasan({ konteks }: { konteks: Konteks }) {
  const utama = panelUntukPeran(konteks.roles)[0];
  if (!utama) return null;
  return <KartuRingkasan kartu={await muatRingkasan(utama, konteks)} />;
}

export async function BagianKendalaKritis({ konteks }: { konteks: Konteks }) {
  const { kritis } = await muatSusunan(konteks);
  return kritis ? <StripKendalaKritis data={kritis} /> : null;
}

export async function BagianAktivitas({ konteks }: { konteks: Konteks }) {
  return <GrafikAktivitas data={await muatAktivitas(konteks)} />;
}

export async function BagianDaftarKerja({ konteks }: { konteks: Konteks }) {
  const [{ tab }, tenggat] = await Promise.all([muatSusunan(konteks), konteksDeadline()]);
  return <DaftarKerja tab={tab} tenggat={tenggat} />;
}
