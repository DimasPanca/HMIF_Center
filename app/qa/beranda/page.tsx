import { notFound } from 'next/navigation';

import { DaftarKerja } from '@/components/dashboard/DaftarKerja';
import { GrafikAktivitas } from '@/components/dashboard/GrafikAktivitas';
import { KartuRingkasan } from '@/components/dashboard/KartuRingkasan';
import { StripKendalaKritis } from '@/components/dashboard/StripKendalaKritis';
import { susunKerja } from '@/components/dashboard/susun-kerja';
import type {
  KartuDashboard,
  RingkasanBeranda,
  TitikAktivitas,
} from '@/components/dashboard/types';
import { AppShell } from '@/components/layout/AppShell';
import { PageHeader } from '@/components/layout/PageHeader';
import { labelPeran } from '@/lib/auth/label-peran';
import type { RoleCode } from '@/lib/auth/permissions';

/**
 * Harness Beranda (hanya di luar produksi): merender komponen Beranda dengan DATA TETAP, tanpa
 * database dan tanpa sesi, untuk memeriksa tampilan di tiga lebar layar.
 *   /qa/beranda            Ketua, berisi
 *   /qa/beranda?role=ANGGOTA
 *   /qa/beranda?kosong=1   keadaan kosong
 */

const HARI_INI = '2026-11-15';

function geser(hari: number): string {
  const d = new Date(`${HARI_INI}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + hari);
  return d.toISOString().slice(0, 10);
}

/** Deret tetap (bukan acak) supaya tangkapan layar selalu sama. */
function aktivitas(kosong: boolean): TitikAktivitas[] {
  return Array.from({ length: 90 }, (_, i) => {
    const akhirPekan = [0, 6].includes(new Date(`${geser(i - 89)}T00:00:00Z`).getUTCDay());
    const semua = kosong
      ? 0
      : Math.round((akhirPekan ? 6 : 18) + 10 * Math.sin(i / 5) + (i % 7) * 2 + i / 6);
    return {
      tanggal: geser(i - 89),
      semua,
      saya: kosong ? 0 : Math.round(semua * (0.18 + 0.1 * Math.cos(i / 4))),
    };
  });
}

const RINGKASAN: Record<'KETUA' | 'ANGGOTA', RingkasanBeranda[]> = {
  KETUA: [
    {
      kunci: 'antrean',
      label: 'Menunggu persetujuan Anda',
      nilai: 5,
      format: 'angka',
      lencana: { teks: 'Perlu tindakan', nada: 'perhatian' },
      sorotan: '3 proker · 2 surat',
      keterangan: 'Antrean persetujuan periode ini',
      href: '/proker/approval',
    },
    {
      kunci: 'proker',
      label: 'Proker berjalan',
      nilai: 12,
      format: 'angka',
      lencana: { teks: '38% selesai', nada: 'netral' },
      sorotan: '34 proker di periode ini',
      keterangan: '13 sudah selesai',
      href: '/proker',
    },
    {
      kunci: 'kendala',
      label: 'Kendala kritis terbuka',
      nilai: 2,
      format: 'angka',
      lencana: { teks: 'Segera tangani', nada: 'bahaya' },
      sorotan: '9 kendala terbuka seluruhnya',
      keterangan: 'Lintas departemen dan acara',
      href: '/departemen/kendala',
    },
    {
      kunci: 'anggaran',
      label: 'Anggaran terserap',
      nilai: 64,
      format: 'persen',
      sorotan: 'Rp 18.450.000 terpakai',
      keterangan: 'dari rencana Rp 28.800.000',
      href: '/acara',
    },
  ],
  ANGGOTA: [
    {
      kunci: 'tugas-saya',
      label: 'Tugas saya',
      nilai: 6,
      format: 'angka',
      sorotan: '2 sedang dikerjakan',
      keterangan: 'Kartu Kanban yang ditugaskan kepada Anda',
      href: '/departemen/kanban',
    },
    {
      kunci: 'tenggat-saya',
      label: 'Tenggat 7 hari ke depan',
      nilai: 3,
      format: 'angka',
      sorotan: 'Selesaikan yang paling dekat dulu',
      keterangan: 'Dari tugas Anda yang belum selesai',
      href: '/departemen/kanban',
    },
    {
      kunci: 'terlambat-saya',
      label: 'Terlambat',
      nilai: 1,
      format: 'angka',
      lencana: { teks: 'Perlu tindakan', nada: 'bahaya' },
      sorotan: 'Tugas melewati tenggat',
      keterangan: 'Kabari Kadept bila ada hambatan',
      href: '/departemen/kanban',
    },
    {
      kunci: 'kendala-saya',
      label: 'Kendala ditugaskan',
      nilai: 0,
      format: 'angka',
      sorotan: 'Tidak ada kendala untuk Anda',
      keterangan: 'Kendala yang belum selesai',
      href: '/departemen/kendala',
    },
  ],
};

const KARTU: Record<'KETUA' | 'ANGGOTA', KartuDashboard[]> = {
  KETUA: [
    {
      kunci: 'approval-antrian',
      panel: 'ketua',
      judul: 'Antrian approval',
      tersedia: true,
      data: [
        {
          id: 'a1',
          label: 'Informatics Festival 2027',
          keterangan: 'Minat dan Bakat · Rafi Pratama',
          tanggal: geser(-1),
          href: '/proker/approval/a1',
          status: 'MENUNGGU_APPROVAL',
        },
        {
          id: 'a2',
          label: 'Company Visit GDP Labs',
          keterangan: 'Eksternal · Laila Nurhaliza',
          tanggal: geser(-2),
          href: '/proker/approval/a2',
          status: 'MENUNGGU_APPROVAL',
        },
        {
          id: 'a3',
          label: 'Latihan Kepemimpinan HMIF',
          keterangan: 'Kaderisasi · Bagas Saputra',
          tanggal: geser(-4),
          href: '/proker/approval/a3',
          status: 'MENUNGGU_APPROVAL_REVISI',
        },
      ],
    },
    {
      kunci: 'kendala-kritis',
      panel: 'ketua',
      judul: 'Kendala kritis',
      tersedia: true,
      data: [
        {
          id: 'k1',
          label: 'Sound system rusak H-1 Seminar Nasional',
          keterangan: 'Divisi Perlengkapan',
          tanggal: geser(0),
          href: '/departemen/kendala/k1',
          prioritas: 'KRITIS',
          status: 'TERBUKA',
        },
        {
          id: 'k2',
          label: 'Pembicara utama membatalkan kehadiran',
          keterangan: 'Riset and Development',
          tanggal: geser(-1),
          href: '/departemen/kendala/k2',
          prioritas: 'KRITIS',
          status: 'SEDANG_DITANGANI',
        },
      ],
    },
    {
      kunci: 'keuangan-ringkas',
      panel: 'ketua',
      judul: 'Ringkasan keuangan seluruh acara',
      tersedia: true,
      data: [],
    },
    {
      kunci: 'aktivitas-terbaru',
      panel: 'ketua',
      judul: 'Aktivitas terbaru',
      tersedia: true,
      data: [
        { id: 'l1', label: 'UPDATE · proker', keterangan: 'Rafi Pratama', tanggal: geser(0) },
        { id: 'l2', label: 'INSERT · nota', keterangan: 'Sinta Maharani', tanggal: geser(0) },
        { id: 'l3', label: 'APPROVE · surat', keterangan: 'Dimas Panca', tanggal: geser(-1) },
      ],
    },
  ],
  ANGGOTA: [
    {
      kunci: 'tugas-saya',
      panel: 'anggota',
      judul: 'Tugas saya',
      tersedia: true,
      data: [
        {
          id: 't1',
          label: 'Hubungi narahubung CDCI untuk company visit',
          status: 'IN_PROGRESS',
          prioritas: 'TINGGI',
          deadline: geser(-1),
        },
        {
          id: 't2',
          label: 'Susun daftar perusahaan sponsor',
          status: 'TODO',
          prioritas: 'SEDANG',
          deadline: geser(2),
        },
        {
          id: 't3',
          label: 'Rapikan arsip proposal studi banding',
          status: 'REVIEW',
          prioritas: 'RENDAH',
          deadline: geser(6),
        },
        {
          id: 't4',
          label: 'Rekap kontak alumni di industri',
          status: 'TODO',
          prioritas: 'KRITIS',
          deadline: geser(12),
        },
        {
          id: 't5',
          label: 'Desain surat permohonan kunjungan',
          status: 'IN_PROGRESS',
          prioritas: 'SEDANG',
        },
      ],
    },
    {
      kunci: 'deadline-terdekat',
      panel: 'anggota',
      judul: 'Deadline terdekat',
      tersedia: true,
      data: [
        {
          id: 't1',
          label: 'Hubungi narahubung CDCI untuk company visit',
          status: 'IN_PROGRESS',
          deadline: geser(-1),
        },
      ],
    },
    {
      kunci: 'kendala-saya',
      panel: 'anggota',
      judul: 'Kendala yang ditugaskan kepada saya',
      tersedia: true,
      data: [],
    },
  ],
};

interface PageProps {
  searchParams: Promise<{ role?: string; kosong?: string }>;
}

export default async function BerandaHarness({ searchParams }: PageProps) {
  if (process.env.NODE_ENV === 'production') notFound();

  const q = await searchParams;
  const peran = q.role?.toUpperCase() === 'ANGGOTA' ? 'ANGGOTA' : 'KETUA';
  const kosong = q.kosong === '1';
  const roles: RoleCode[] = [peran];
  const ringkasan = kosong
    ? RINGKASAN[peran].map((r) => ({
        ...r,
        nilai: 0,
        lencana: undefined,
        sorotan: 'Belum ada data',
        keterangan: r.keterangan,
      }))
    : RINGKASAN[peran];
  const kartu = kosong
    ? KARTU[peran].map((k) => (k.tersedia ? { ...k, data: [] } : k))
    : KARTU[peran];
  const { kritis, tab } = susunKerja(kartu, roles);

  return (
    <AppShell
      email="harness@uji.test"
      fakta={{ kodeDepartemen: peran === 'ANGGOTA' ? ['EKS'] : [], panitia: false }}
      jumlahApproval={{ proker: kosong ? 0 : 3, surat: kosong ? 0 : 2, nota: 0 }}
      nama="Pengguna Uji"
      periode={[{ id: 'periode-uji', nama: 'Kabinet Vardhana 2026/2027', status: 'AKTIF' }]}
      periodeAktifId="periode-uji"
      roles={roles}
    >
      <main className="@container/main flex flex-1 flex-col gap-4 py-4 text-primary md:gap-6 md:py-6">
        <PageHeader
          className="px-4 lg:px-6"
          judul="Halo, Pengguna"
          deskripsi={`Minggu, 15 November 2026 · ${labelPeran(roles)} · data contoh harness`}
        />
        <div data-testid="dashboard" className="flex flex-col gap-4 md:gap-6">
          <KartuRingkasan kartu={ringkasan} />
          {kritis ? <StripKendalaKritis data={kritis} /> : null}
          <div className="px-4 lg:px-6">
            <GrafikAktivitas data={aktivitas(kosong)} />
          </div>
          <DaftarKerja
            tab={tab}
            tenggat={{ ambang: { peringatan: 7, kritis: 2 }, hariIni: HARI_INI }}
          />
        </div>
      </main>
    </AppShell>
  );
}
