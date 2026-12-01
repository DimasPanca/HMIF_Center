'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CircleAlert,
  ExternalLink,
  HandCoins,
  MapPin,
  Pencil,
  Plus,
  Radar,
  ScanSearch,
  Trash2,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { peringkatLokasi } from '@/lib/radar/wilayah';
import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';
import { FormBukti, type TargetBukti } from './FormBukti';
import { FormMitra, type AwalMitra } from './FormMitra';
import type { BuktiTampil, MitraTampil } from './tipe';

const sah = (b: BuktiTampil) => b.status === 'LULUS' || b.status === 'TERVERIFIKASI';

function DaftarBukti({
  bukti,
  bolehTulis,
  onUbah,
}: {
  bukti: readonly BuktiTampil[];
  bolehTulis: boolean;
  onUbah: () => void;
}) {
  const [sibuk, setSibuk] = useState<string | null>(null);
  async function aksi(id: string, method: 'PATCH' | 'DELETE') {
    setSibuk(id + method);
    await panggil(`/api/departemen/eksternal/bukti/${id}`, method);
    setSibuk(null);
    onUbah();
  }
  if (bukti.length === 0) return <span className="text-tertiary">Belum ada bukti</span>;
  return (
    <ul className="grid gap-1.5">
      {bukti.map((b) => (
        <li key={b.id} className="group/bukti flex items-start gap-1.5">
          {sah(b) ? (
            <BadgeCheck
              className="mt-0.5 size-4 shrink-0 text-[var(--success)]"
              aria-label="Bukti tervalidasi"
            />
          ) : (
            <CircleAlert
              className="mt-0.5 size-4 shrink-0 text-[var(--warning)]"
              aria-label="Perlu dicek manual"
            />
          )}
          <span className="min-w-0">
            <a
              href={b.tautan}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-link hover:underline"
              title={b.kutipan ?? undefined}
            >
              {b.kampus}
            </a>
            {b.keterangan ? <span className="text-secondary">, {b.keterangan}</span> : null}
            {!sah(b) && bolehTulis ? (
              <button
                type="button"
                className="ml-1.5 text-[12px] font-medium text-[var(--warning)] underline-offset-2 hover:underline"
                disabled={sibuk === b.id + 'PATCH'}
                onClick={() => void aksi(b.id, 'PATCH')}
              >
                Sudah saya cek
              </button>
            ) : null}
          </span>
          {bolehTulis ? (
            <button
              type="button"
              aria-label={`Hapus bukti ${b.kampus}`}
              className="ml-auto rounded-sm p-0.5 text-tertiary opacity-0 transition-opacity group-hover/bukti:opacity-100 hover:text-danger focus-visible:opacity-100 max-md:opacity-100"
              onClick={() => void aksi(b.id, 'DELETE')}
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Tabel({
  data,
  jenis,
  bolehTulis,
  onSunting,
  onBukti,
  onUbah,
}: {
  data: readonly MitraTampil[];
  jenis: 'COMVIS' | 'SPONSOR';
  bolehTulis: boolean;
  onSunting: (m: MitraTampil) => void;
  onBukti: (t: TargetBukti) => void;
  onUbah: () => void;
}) {
  const [hapus, setHapus] = useState<string | null>(null);
  async function hapusSatu(id: string) {
    setHapus(id);
    await panggil(`/api/departemen/eksternal/mitra/${id}`, 'DELETE');
    setHapus(null);
    onUbah();
  }
  return (
    <div data-kartu-hp className="relative overflow-x-auto rounded-xl border border-default bg-panel">
      <table
        className="w-full min-w-[900px] border-collapse text-[13px]"
        data-testid={`tabel-${jenis.toLowerCase()}`}
      >
        <thead className="bg-subtle text-left text-[12px] text-secondary">
          <tr className="border-b border-default">
            <th className="h-9 w-[22%] px-3 pl-4 font-medium">Perusahaan</th>
            <th className="h-9 w-[24%] px-3 font-medium">Narahubung resmi</th>
            <th className="h-9 px-3 font-medium">
              {jenis === 'SPONSOR' ? 'Kampus yang pernah disponsori' : 'Kampus yang pernah comvis'}
            </th>
            <th className="h-9 w-[20%] px-3 font-medium">Catatan</th>
            <th className="h-9 w-24 px-3 pr-4">
              <span className="sr-only">Aksi</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)] align-top">
          {data.map((m) => (
            <tr key={m.id}>
              <td className="px-3 py-3 pl-4">
                {m.situs ? (
                  <a
                    href={m.situs}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-start gap-1 font-medium text-primary hover:underline"
                  >
                    {m.nama}
                    <ExternalLink
                      className="mt-0.5 size-3.5 shrink-0 text-tertiary"
                      aria-hidden="true"
                    />
                  </a>
                ) : (
                  <p className="font-medium text-primary">{m.nama}</p>
                )}
                {m.lokasi ? (
                  <p className="mt-0.5 flex items-center gap-1 text-[12px] text-tertiary">
                    <MapPin className="size-3" aria-hidden="true" />
                    {m.lokasi}
                  </p>
                ) : null}
                {m.bidang ? <p className="mt-0.5 text-[12px] text-tertiary">{m.bidang}</p> : null}
                {m.asal === 'KANDIDAT_AI' ? (
                  <Badge variant="outline" tone="info" className="mt-1">
                    <Radar data-slot="badge-icon" aria-hidden="true" />
                    Data otomatis
                  </Badge>
                ) : null}
              </td>
              <td
                className="px-3 py-3 break-words whitespace-pre-wrap text-secondary"
                data-label="Narahubung"
              >
                <span>{m.narahubung || '-'}</span>
              </td>
              <td
                className="px-3 py-3"
                data-label={jenis === 'SPONSOR' ? 'Disponsori' : 'Pernah comvis'}
              >
                <div className="grid gap-2">
                  <DaftarBukti
                    bukti={m.bukti.filter((b) => b.jenis === jenis)}
                    bolehTulis={bolehTulis && !m.periode_lalu}
                    onUbah={onUbah}
                  />
                  {bolehTulis && !m.periode_lalu ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="-ml-2 w-fit text-[12px]"
                      onClick={() => onBukti({ mitraId: m.id, nama: m.nama, jenis })}
                    >
                      <Plus aria-hidden="true" />
                      Tambah bukti
                    </Button>
                  ) : null}
                </div>
              </td>
              <td className="px-3 py-3 whitespace-pre-wrap text-secondary" data-label="Catatan">
                <span>{m.catatan || '-'}</span>
              </td>
              <td className="px-3 py-3 pr-4" data-label="">
                {bolehTulis && !m.periode_lalu ? (
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Sunting ${m.nama}`}
                      onClick={() => onSunting(m)}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`${m.asal === 'KANDIDAT_AI' ? 'Tolak' : 'Hapus'} ${m.nama}`}
                      title={m.asal === 'KANDIDAT_AI' ? 'Tolak (tidak akan dimunculkan radar lagi)' : 'Hapus'}
                      loading={hapus === m.id}
                      onClick={() => void hapusSatu(m.id)}
                    >
                      {m.asal === 'KANDIDAT_AI' ? <X aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
                    </Button>
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const AWAL_KUNJUNGAN = ['Huawei Indonesia', 'GDP Labs'];

/** Tab Perusahaan (riwayat kunjungan + rekomendasi company visit) atau tab Sponsor. */
export function PanelMitra({
  data,
  mode,
  bolehTulis,
}: {
  data: readonly MitraTampil[];
  mode: 'COMVIS' | 'SPONSOR';
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<AwalMitra>(null);
  const [bukti, setBukti] = useState<TargetBukti | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [radar, setRadar] = useState<'sibuk' | null>(null);
  const [galatRadar, setGalatRadar] = useState<string | null>(null);
  const segarkan = () => router.refresh();

  async function cariBukti() {
    setRadar('sibuk');
    setGalatRadar(null);
    setInfo(null);
    const h = await panggil<{ berita: number; dibuka: number; buktiBaru: number; perusahaanBaru: number }>(
      '/api/departemen/eksternal/radar',
      'POST',
    );
    setRadar(null);
    if (!h.ok) return setGalatRadar(h.pesan);
    const r = h.data;
    setInfo(
      r.buktiBaru > 0
        ? `${r.buktiBaru} bukti baru dari ${r.dibuka} halaman (${r.perusahaanBaru} perusahaan baru).`
        : `Belum ada bukti baru dari ${r.dibuka} halaman yang dibuka. Pencarian juga berjalan setiap hari.`,
    );
    segarkan();
  }

  const tombolRadar = bolehTulis ? (
    <Button
      variant="outline"
      size="sm"
      loading={radar === 'sibuk'}
      onClick={() => void cariBukti()}
      title="Cari berita kampus lain yang disponsori atau company visit, lalu cek halamannya"
      data-testid="mitra-radar"
    >
      <Radar aria-hidden="true" />
      Cari bukti otomatis
    </Button>
  ) : null;
  const pesanRadar = (
    <>
      {radar === 'sibuk' ? (
        <p role="status" className="text-[13px] text-secondary">
          Mencari berita kampus lain dan membuka halamannya. Biasanya butuh satu sampai dua menit…
        </p>
      ) : null}
      {galatRadar ? (
        <p role="alert" className="text-[13px] text-danger">
          {galatRadar}
        </p>
      ) : null}
    </>
  );

  // ADR-076: yang paling mudah dijangkau dulu (Jakarta, lalu Banten, lalu Jawa Barat sampai Bandung).
  const urutDekat = (a: MitraTampil, b: MitraTampil) => peringkatLokasi(a.lokasi) - peringkatLokasi(b.lokasi);
  const dikunjungi = data.filter((m) => m.status === 'DIKUNJUNGI');
  const rekomendasi = data
    .filter((m) => m.status === 'REKOMENDASI' && m.untuk_comvis && !m.periode_lalu)
    .sort(urutDekat);
  const calonSponsor = data.filter((m) => m.untuk_sponsor && !m.periode_lalu).sort(urutDekat);
  const sponsorSah = calonSponsor.filter((m) =>
    m.bukti.some((b) => b.jenis === 'SPONSOR' && sah(b)),
  );
  const perluBukti = calonSponsor.filter((m) => !sponsorSah.includes(m));
  const belumAdaAwal = AWAL_KUNJUNGAN.filter(
    (n) => !dikunjungi.some((m) => m.nama.toLowerCase() === n.toLowerCase()),
  );

  const dialog = (
    <>
      {form !== null ? (
        <FormMitra
          awal={form}
          onTutup={(ok) => {
            setForm(null);
            if (ok) segarkan();
          }}
        />
      ) : null}
      <FormBukti
        target={bukti}
        onTutup={(pesan) => {
          setBukti(null);
          if (pesan) {
            setInfo(pesan);
            segarkan();
          }
        }}
      />
    </>
  );
  const pesanInfo = info ? (
    <p
      role="status"
      className="rounded-md bg-[var(--success-subtle)] px-3 py-2 text-[13px] text-primary"
    >
      {info}
    </p>
  ) : null;

  if (mode === 'SPONSOR') {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-[13px] leading-5 text-secondary">
            Perusahaan hanya tampil sebagai rekomendasi sponsor bila punya{' '}
            <strong className="text-primary">bukti kampus lain pernah disponsori</strong>, dan
            halaman buktinya sudah dicek server atau pengurus.
          </p>
          {bolehTulis ? (
            <div className="flex flex-wrap gap-2">
              {tombolRadar}
              <Button
                size="sm"
                onClick={() => setForm({ untuk_sponsor: true, untuk_comvis: false })}
                data-testid="sponsor-tambah"
              >
                <Plus aria-hidden="true" />
                Tambah calon sponsor
              </Button>
            </div>
          ) : null}
        </div>
        <p className="text-[12px] text-tertiary">
          Dicari setiap hari dari situs kampus dan himpunan di Jakarta, Tangerang, dan Bandung serta berita.
          Hanya perusahaan di Banten, Jabodetabek, sampai Bandung; Jakarta ditampilkan lebih dulu.
        </p>
        {pesanRadar}
        {pesanInfo}
        {sponsorSah.length ? (
          <Tabel
            data={sponsorSah}
            jenis="SPONSOR"
            bolehTulis={bolehTulis}
            onSunting={setForm}
            onBukti={setBukti}
            onUbah={segarkan}
          />
        ) : (
          <Empty className="min-h-[200px] border border-default">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HandCoins aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Belum ada rekomendasi sponsor yang terbukti</EmptyTitle>
              <EmptyDescription>
                Tambahkan calon sponsor, lalu lampirkan tautan bukti kampus yang pernah
                disponsorinya.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {perluBukti.length ? (
          <section className="flex flex-col gap-2">
            <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-primary">
              <CircleAlert className="size-4 text-[var(--warning)]" aria-hidden="true" />
              Menunggu bukti ({perluBukti.length})
            </h2>
            <p className="text-[13px] text-secondary">
              Belum tampil sebagai rekomendasi sampai ada bukti sponsor yang sah.
            </p>
            <Tabel
              data={perluBukti}
              jenis="SPONSOR"
              bolehTulis={bolehTulis}
              onSunting={setForm}
              onBukti={setBukti}
              onUbah={segarkan}
            />
          </section>
        ) : null}
        {dialog}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3" aria-labelledby="judul-dikunjungi">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="judul-dikunjungi" className="text-[16px] font-semibold text-primary">
            Pernah dikunjungi
          </h2>
          {bolehTulis ? (
            <Button variant="outline" size="sm" onClick={() => setForm({ status: 'DIKUNJUNGI' })}>
              <Plus aria-hidden="true" />
              Catat kunjungan
            </Button>
          ) : null}
        </div>
        {dikunjungi.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="daftar-dikunjungi">
            {dikunjungi.map((m) => (
              <li
                key={m.id}
                className="flex items-start gap-3 rounded-xl border border-default bg-panel p-3"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-secondary">
                  <Building2 className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium text-primary">{m.nama}</p>
                  <p className="text-[12px] text-tertiary">
                    {[
                      m.tanggal_kunjungan
                        ? formatTanggalPendek(m.tanggal_kunjungan)
                        : 'Tanggal belum dicatat',
                      m.periode_lalu ? 'periode lalu' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {bolehTulis && !m.periode_lalu ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Sunting ${m.nama}`}
                    onClick={() => setForm(m)}
                  >
                    <Pencil aria-hidden="true" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-secondary">Belum ada catatan kunjungan.</p>
        )}
        {bolehTulis && belumAdaAwal.length ? (
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-secondary">
            Catat cepat:
            {belumAdaAwal.map((n) => (
              <Button
                key={n}
                variant="outline"
                size="sm"
                onClick={() => setForm({ nama: n, status: 'DIKUNJUNGI' })}
              >
                <Plus aria-hidden="true" />
                {n}
              </Button>
            ))}
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="judul-rekomendasi">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="judul-rekomendasi" className="text-[16px] font-semibold text-primary">
              Rekomendasi company visit
            </h2>
            <p className="text-[13px] text-secondary">
              Perusahaan yang relevan dengan Informatika, dengan bukti kampus lain pernah
              berkunjung.
            </p>
          </div>
          {bolehTulis ? (
            <div className="flex flex-wrap gap-2">
              {tombolRadar}
              <Button size="sm" onClick={() => setForm({})} data-testid="mitra-tambah">
                <Plus aria-hidden="true" />
                Tambah perusahaan
              </Button>
            </div>
          ) : null}
        </div>
        {pesanRadar}
        {pesanInfo}
        {rekomendasi.length ? (
          <Tabel
            data={rekomendasi}
            jenis="COMVIS"
            bolehTulis={bolehTulis}
            onSunting={setForm}
            onBukti={setBukti}
            onUbah={segarkan}
          />
        ) : (
          <Empty className="min-h-[200px] border border-default">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ScanSearch aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Belum ada rekomendasi</EmptyTitle>
              <EmptyDescription>
                Tambahkan perusahaan tujuan (mis. CDCI, ISC Tower) beserta bukti kampus yang pernah
                company visit ke sana.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
      {dialog}
    </div>
  );
}
