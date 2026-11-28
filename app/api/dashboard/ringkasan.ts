/**
 * Ringkasan Beranda v3 (ADR-065): empat kartu angka per peran dan grafik aktivitas.
 * SERVER-ONLY. Semua angka dihitung dari database; tidak ada tren atau persentase karangan.
 *
 * Kontrak `/api/dashboard` (DASHBOARD_CONTRACT.md) tidak berubah: modul ini hanya dipakai halaman.
 */

import type {
  PanelDashboardKey,
  RingkasanBeranda,
  TitikAktivitas,
} from '@/components/dashboard/types';
import type { Konteks } from '@/lib/auth/guard';
import { can } from '@/lib/auth/permissions';
import { db } from '@/lib/db/client';
import { formatRupiah } from '@/lib/utils/format-rupiah';

if (typeof window !== 'undefined') {
  throw new Error('Ringkasan beranda hanya boleh dimuat di server.');
}

type K = Konteks & { periodeId: string };

const angka = (n: number) => n.toLocaleString('id-ID');
const persen = (bagian: number, total: number) =>
  total > 0 ? Math.round((bagian / total) * 100) : 0;

/** Antrean persetujuan milik pengguna, per jenis (sumber yang sama dengan badge sidebar). */
async function antreanSaya(k: K): Promise<{ proker: number; surat: number }> {
  const baris = await db.v_antrian_approval.findMany({
    where: { periode_id: k.periodeId },
    select: { approver_roles: true, jenis: true },
  });
  const hasil = { proker: 0, surat: 0 };
  for (const b of baris) {
    if (!b.approver_roles.some((r) => k.roles.includes(r))) continue;
    if (b.jenis === 'PROKER') hasil.proker += 1;
    if (b.jenis === 'SURAT') hasil.surat += 1;
  }
  return hasil;
}

function kartuAntrean(a: { proker: number; surat: number }, roles: K['roles']): RingkasanBeranda {
  const total = a.proker + a.surat;
  const keSurat =
    can(roles, 'surat.approve') && (a.surat > a.proker || !can(roles, 'proker.approve'));
  return {
    kunci: 'antrean',
    label: 'Menunggu persetujuan Anda',
    nilai: total,
    format: 'angka',
    lencana:
      total > 0 ? { teks: 'Perlu tindakan', nada: 'perhatian' } : { teks: 'Kosong', nada: 'baik' },
    sorotan:
      total > 0 ? `${angka(a.proker)} proker · ${angka(a.surat)} surat` : 'Tidak ada yang menunggu',
    keterangan: 'Antrean persetujuan periode ini',
    href: keSurat ? '/surat/approval' : '/proker/approval',
  };
}

async function anggaran(periodeId: string) {
  const baris = await db.$queryRaw<{ rencana: number; aktual: number; sisa: number }[]>`
    SELECT COALESCE(sum(v.total_rencana), 0)::float8 AS rencana,
           COALESCE(sum(v.total_aktual), 0)::float8 AS aktual,
           COALESCE(sum(v.sisa), 0)::float8 AS sisa
    FROM v_ringkasan_rab v
    JOIN divisi d ON d.id = v.divisi_id
    JOIN kepanitiaan kp ON kp.id = d.kepanitiaan_id
    JOIN proker p ON p.id = kp.proker_id
    WHERE p.periode_id = ${periodeId}::uuid
  `;
  return baris[0] ?? { rencana: 0, aktual: 0, sisa: 0 };
}

async function ringkasKetua(k: K): Promise<RingkasanBeranda[]> {
  const [antre, hitung, uang] = await Promise.all([
    antreanSaya(k),
    db.$queryRaw<
      { total: number; berjalan: number; selesai: number; terbuka: number; kritis: number }[]
    >`
      SELECT
        (SELECT count(*)::int FROM proker WHERE periode_id = ${k.periodeId}::uuid) AS total,
        (SELECT count(*)::int FROM proker WHERE periode_id = ${k.periodeId}::uuid AND status = 'BERJALAN') AS berjalan,
        (SELECT count(*)::int FROM proker WHERE periode_id = ${k.periodeId}::uuid AND status = 'SELESAI') AS selesai,
        (SELECT count(*)::int FROM kendala WHERE periode_id = ${k.periodeId}::uuid AND status <> 'SELESAI') AS terbuka,
        (SELECT count(*)::int FROM kendala WHERE periode_id = ${k.periodeId}::uuid AND status <> 'SELESAI' AND prioritas = 'KRITIS') AS kritis
    `,
    anggaran(k.periodeId),
  ]);
  const h = hitung[0] ?? { total: 0, berjalan: 0, selesai: 0, terbuka: 0, kritis: 0 };
  const serap = persen(uang.aktual, uang.rencana);
  return [
    kartuAntrean(antre, k.roles),
    {
      kunci: 'proker',
      label: 'Proker berjalan',
      nilai: h.berjalan,
      format: 'angka',
      lencana:
        h.total > 0
          ? { teks: `${persen(h.selesai, h.total)}% selesai`, nada: 'netral' }
          : undefined,
      sorotan: `${angka(h.total)} proker di periode ini`,
      keterangan: `${angka(h.selesai)} sudah selesai`,
      href: '/proker',
    },
    {
      kunci: 'kendala',
      label: 'Kendala kritis terbuka',
      nilai: h.kritis,
      format: 'angka',
      lencana:
        h.kritis > 0 ? { teks: 'Segera tangani', nada: 'bahaya' } : { teks: 'Aman', nada: 'baik' },
      sorotan: `${angka(h.terbuka)} kendala terbuka seluruhnya`,
      keterangan: 'Lintas departemen dan acara',
      href: '/departemen/kendala',
    },
    {
      kunci: 'anggaran',
      label: 'Anggaran terserap',
      nilai: serap,
      format: 'persen',
      lencana: serap > 100 ? { teks: 'Melebihi rencana', nada: 'bahaya' } : undefined,
      sorotan: `${formatRupiah(uang.aktual)} terpakai`,
      keterangan: `dari rencana ${formatRupiah(uang.rencana)}`,
      href: '/acara',
    },
  ];
}

async function ringkasSekum(k: K): Promise<RingkasanBeranda[]> {
  const [antre, hitung] = await Promise.all([
    antreanSaya(k),
    db.$queryRaw<
      { bulan_ini: number; terbit: number; draf: number; notulensi: number; nomor: number | null }[]
    >`
      SELECT
        (SELECT count(*)::int FROM surat WHERE periode_id = ${k.periodeId}::uuid AND status = 'TERBIT'
           AND date_trunc('month', tanggal_surat) = date_trunc('month', hari_ini_jakarta())) AS bulan_ini,
        (SELECT count(*)::int FROM surat WHERE periode_id = ${k.periodeId}::uuid AND status = 'TERBIT') AS terbit,
        (SELECT count(*)::int FROM surat WHERE periode_id = ${k.periodeId}::uuid AND status = 'DRAFT') AS draf,
        (SELECT count(*)::int FROM notulensi WHERE periode_id = ${k.periodeId}::uuid) AS notulensi,
        (SELECT nomor_terakhir FROM surat_counter WHERE periode_id = ${k.periodeId}::uuid) AS nomor
    `,
  ]);
  const h = hitung[0] ?? { bulan_ini: 0, terbit: 0, draf: 0, notulensi: 0, nomor: 0 };
  const nomor = h.nomor ?? 0;
  return [
    kartuAntrean(antre, k.roles),
    {
      kunci: 'surat-bulan',
      label: 'Surat terbit bulan ini',
      nilai: h.bulan_ini,
      format: 'angka',
      lencana: h.draf > 0 ? { teks: `${angka(h.draf)} draf`, nada: 'netral' } : undefined,
      sorotan: `${angka(h.terbit)} surat terbit periode ini`,
      keterangan: 'Semua jenis surat',
      href: '/surat',
    },
    {
      kunci: 'nomor-surat',
      label: 'Nomor surat terakhir',
      nilai: nomor,
      format: 'angka',
      sorotan: `Nomor berikutnya ${angka(nomor + 1)}`,
      keterangan: 'Penomoran otomatis periode ini',
      href: '/surat',
    },
    {
      kunci: 'notulensi',
      label: 'Notulensi tersimpan',
      nilai: h.notulensi,
      format: 'angka',
      sorotan: 'Arsip rapat periode ini',
      keterangan: 'Termasuk action item-nya',
      href: '/sekretariat/notulensi',
    },
  ];
}

async function ringkasBendum(k: K): Promise<RingkasanBeranda[]> {
  const [uang, nota] = await Promise.all([
    anggaran(k.periodeId),
    db.$queryRaw<{ jumlah: number; total: number }[]>`
      SELECT count(*)::int AS jumlah, COALESCE(sum(n.total_nota), 0)::float8 AS total
      FROM nota n
      JOIN divisi d ON d.id = n.divisi_id
      JOIN kepanitiaan kp ON kp.id = d.kepanitiaan_id
      JOIN proker p ON p.id = kp.proker_id
      WHERE p.periode_id = ${k.periodeId}::uuid AND n.status = 'MENUNGGU_VERIFIKASI'
    `,
  ]);
  const n = nota[0] ?? { jumlah: 0, total: 0 };
  const serap = persen(uang.aktual, uang.rencana);
  return [
    {
      kunci: 'nota',
      label: 'Nota menunggu verifikasi',
      nilai: n.jumlah,
      format: 'angka',
      lencana:
        n.jumlah > 0
          ? { teks: 'Perlu tindakan', nada: 'perhatian' }
          : { teks: 'Kosong', nada: 'baik' },
      sorotan: n.jumlah > 0 ? `Senilai ${formatRupiah(n.total)}` : 'Semua nota sudah diperiksa',
      keterangan: 'Seluruh acara periode ini',
      href: '/keuangan/nota/verifikasi',
    },
    {
      kunci: 'rencana',
      label: 'Total rencana anggaran',
      nilai: uang.rencana,
      format: 'rupiah',
      sorotan: 'Jumlah RAB semua divisi',
      keterangan: 'Seluruh acara periode ini',
      href: '/acara',
    },
    {
      kunci: 'realisasi',
      label: 'Realisasi',
      nilai: uang.aktual,
      format: 'rupiah',
      lencana: { teks: `${serap}% terserap`, nada: serap > 100 ? 'bahaya' : 'netral' },
      sorotan: 'Dari nota yang terverifikasi',
      keterangan: `dari rencana ${formatRupiah(uang.rencana)}`,
      href: '/keuangan/nota/semua',
    },
    {
      kunci: 'sisa',
      label: 'Sisa anggaran',
      nilai: uang.sisa,
      format: 'rupiah',
      lencana: uang.sisa < 0 ? { teks: 'Lebih anggaran', nada: 'bahaya' } : undefined,
      sorotan: uang.sisa < 0 ? 'Realisasi melebihi rencana' : 'Masih tersedia',
      keterangan: 'Rencana dikurangi realisasi',
      href: '/acara',
    },
  ];
}

async function ringkasKadept(k: K): Promise<RingkasanBeranda[]> {
  const ids = k.departemenIds;
  type Hitung = {
    proker: number;
    berjalan: number;
    tugas: number;
    tinjau: number;
    dekat: number;
    telat: number;
    kendala: number;
    kritis: number;
  };
  const hitung = ids.length
    ? await db.$queryRaw<Hitung[]>`
        WITH kartu AS (
          SELECT c.kolom, c.deadline
          FROM kanban_card c
          LEFT JOIN proker p ON p.id = c.proker_id
          WHERE c.departemen_id = ANY(${ids}::uuid[])
            AND (p.periode_id = ${k.periodeId}::uuid OR c.proker_id IS NULL)
        ), masalah AS (
          SELECT prioritas FROM kendala
          WHERE periode_id = ${k.periodeId}::uuid AND departemen_id = ANY(${ids}::uuid[]) AND status <> 'SELESAI'
        )
        SELECT
          (SELECT count(*)::int FROM proker WHERE periode_id = ${k.periodeId}::uuid AND departemen_id = ANY(${ids}::uuid[])) AS proker,
          (SELECT count(*)::int FROM proker WHERE periode_id = ${k.periodeId}::uuid AND departemen_id = ANY(${ids}::uuid[]) AND status = 'BERJALAN') AS berjalan,
          (SELECT count(*)::int FROM kartu WHERE kolom <> 'DONE') AS tugas,
          (SELECT count(*)::int FROM kartu WHERE kolom = 'REVIEW') AS tinjau,
          (SELECT count(*)::int FROM kartu WHERE kolom <> 'DONE' AND deadline BETWEEN hari_ini_jakarta() AND hari_ini_jakarta() + 7) AS dekat,
          (SELECT count(*)::int FROM kartu WHERE kolom <> 'DONE' AND deadline < hari_ini_jakarta()) AS telat,
          (SELECT count(*)::int FROM masalah) AS kendala,
          (SELECT count(*)::int FROM masalah WHERE prioritas = 'KRITIS') AS kritis
      `
    : [];
  const h: Hitung = hitung[0] ?? {
    proker: 0,
    berjalan: 0,
    tugas: 0,
    tinjau: 0,
    dekat: 0,
    telat: 0,
    kendala: 0,
    kritis: 0,
  };
  return [
    {
      kunci: 'proker-dept',
      label: 'Proker departemen berjalan',
      nilai: h.berjalan,
      format: 'angka',
      sorotan: `${angka(h.proker)} proker di periode ini`,
      keterangan: 'Milik departemen Anda',
      href: '/proker',
    },
    {
      kunci: 'tugas-dept',
      label: 'Tugas terbuka',
      nilai: h.tugas,
      format: 'angka',
      lencana:
        h.tinjau > 0 ? { teks: `${angka(h.tinjau)} perlu ditinjau`, nada: 'perhatian' } : undefined,
      sorotan: 'Kartu Kanban yang belum selesai',
      keterangan: 'Seluruh anggota departemen',
      href: '/departemen/kanban',
    },
    {
      kunci: 'tenggat-dept',
      label: 'Tenggat 7 hari ke depan',
      nilai: h.dekat,
      format: 'angka',
      lencana:
        h.telat > 0
          ? { teks: `${angka(h.telat)} terlambat`, nada: 'bahaya' }
          : { teks: 'Tidak ada yang terlambat', nada: 'baik' },
      sorotan: h.telat > 0 ? 'Ada tugas yang melewati tenggat' : 'Semua tugas masih dalam tenggat',
      keterangan: 'Dari kartu Kanban departemen',
      href: '/departemen/kanban',
    },
    {
      kunci: 'kendala-dept',
      label: 'Kendala terbuka',
      nilai: h.kendala,
      format: 'angka',
      lencana: h.kritis > 0 ? { teks: `${angka(h.kritis)} kritis`, nada: 'bahaya' } : undefined,
      sorotan: h.kendala > 0 ? 'Menunggu ditangani' : 'Tidak ada kendala terbuka',
      keterangan: 'Di departemen Anda',
      href: '/departemen/kendala',
    },
  ];
}

async function ringkasAnggota(k: K): Promise<RingkasanBeranda[]> {
  const u = k.sesi.userId;
  const hitung = await db.$queryRaw<
    { tugas: number; jalan: number; dekat: number; telat: number; kendala: number }[]
  >`
    WITH kartu AS (
      SELECT kolom, deadline FROM kanban_card WHERE assignee_id = ${u}::uuid AND kolom <> 'DONE'
    )
    SELECT
      (SELECT count(*)::int FROM kartu) AS tugas,
      (SELECT count(*)::int FROM kartu WHERE kolom = 'IN_PROGRESS') AS jalan,
      (SELECT count(*)::int FROM kartu WHERE deadline BETWEEN hari_ini_jakarta() AND hari_ini_jakarta() + 7) AS dekat,
      (SELECT count(*)::int FROM kartu WHERE deadline < hari_ini_jakarta()) AS telat,
      (SELECT count(*)::int FROM kendala WHERE periode_id = ${k.periodeId}::uuid AND assignee_id = ${u}::uuid AND status <> 'SELESAI') AS kendala
  `;
  const h = hitung[0] ?? { tugas: 0, jalan: 0, dekat: 0, telat: 0, kendala: 0 };
  return [
    {
      kunci: 'tugas-saya',
      label: 'Tugas saya',
      nilai: h.tugas,
      format: 'angka',
      sorotan: `${angka(h.jalan)} sedang dikerjakan`,
      keterangan: 'Kartu Kanban yang ditugaskan kepada Anda',
      href: '/departemen/kanban',
    },
    {
      kunci: 'tenggat-saya',
      label: 'Tenggat 7 hari ke depan',
      nilai: h.dekat,
      format: 'angka',
      sorotan: h.dekat > 0 ? 'Selesaikan yang paling dekat dulu' : 'Tidak ada tenggat minggu ini',
      keterangan: 'Dari tugas Anda yang belum selesai',
      href: '/departemen/kanban',
    },
    {
      kunci: 'terlambat-saya',
      label: 'Terlambat',
      nilai: h.telat,
      format: 'angka',
      lencana:
        h.telat > 0 ? { teks: 'Perlu tindakan', nada: 'bahaya' } : { teks: 'Aman', nada: 'baik' },
      sorotan: h.telat > 0 ? 'Tugas melewati tenggat' : 'Tidak ada tugas terlambat',
      keterangan: 'Kabari Kadept bila ada hambatan',
      href: '/departemen/kanban',
    },
    {
      kunci: 'kendala-saya',
      label: 'Kendala ditugaskan',
      nilai: h.kendala,
      format: 'angka',
      sorotan: h.kendala > 0 ? 'Menunggu Anda tangani' : 'Tidak ada kendala untuk Anda',
      keterangan: 'Kendala yang belum selesai',
      href: '/departemen/kendala',
    },
  ];
}

async function ringkasBph(k: K): Promise<RingkasanBeranda[]> {
  const hitung = await db.$queryRaw<
    { total: number; tepat: number; telat: number; terbuka: number; kritis: number }[]
  >`
    SELECT
      (SELECT count(*)::int FROM proker WHERE periode_id = ${k.periodeId}::uuid) AS total,
      (SELECT count(*)::int FROM proker WHERE periode_id = ${k.periodeId}::uuid AND status IN ('DISETUJUI', 'BERJALAN')
         AND (tanggal_hari_h_selesai IS NULL OR tanggal_hari_h_selesai >= hari_ini_jakarta())) AS tepat,
      (SELECT count(*)::int FROM proker WHERE periode_id = ${k.periodeId}::uuid AND status IN ('DISETUJUI', 'BERJALAN')
         AND tanggal_hari_h_selesai < hari_ini_jakarta()) AS telat,
      (SELECT count(*)::int FROM kendala WHERE periode_id = ${k.periodeId}::uuid AND status <> 'SELESAI') AS terbuka,
      (SELECT count(*)::int FROM kendala WHERE periode_id = ${k.periodeId}::uuid AND status <> 'SELESAI' AND prioritas = 'KRITIS') AS kritis
  `;
  const h = hitung[0] ?? { total: 0, tepat: 0, telat: 0, terbuka: 0, kritis: 0 };
  const aktif = h.tepat + h.telat;
  return [
    {
      kunci: 'proker-total',
      label: 'Proker periode ini',
      nilai: h.total,
      format: 'angka',
      sorotan: `${angka(aktif)} disetujui atau berjalan`,
      keterangan: 'Seluruh departemen',
      href: '/proker',
    },
    {
      kunci: 'kepatuhan',
      label: 'Tepat jalur',
      nilai: persen(h.tepat, aktif),
      format: 'persen',
      sorotan: `${angka(h.tepat)} dari ${angka(aktif)} proker aktif`,
      keterangan: 'Belum melewati tanggal selesai',
      href: '/proker/gantt',
    },
    {
      kunci: 'proker-telat',
      label: 'Proker terlambat',
      nilai: h.telat,
      format: 'angka',
      lencana:
        h.telat > 0
          ? { teks: 'Perlu perhatian', nada: 'perhatian' }
          : { teks: 'Aman', nada: 'baik' },
      sorotan: h.telat > 0 ? 'Melewati tanggal selesai' : 'Tidak ada proker terlambat',
      keterangan: 'Status Disetujui atau Berjalan',
      href: '/proker',
    },
    {
      kunci: 'kendala-lintas',
      label: 'Kendala terbuka',
      nilai: h.terbuka,
      format: 'angka',
      lencana: h.kritis > 0 ? { teks: `${angka(h.kritis)} kritis`, nada: 'bahaya' } : undefined,
      sorotan: 'Lintas departemen dan acara',
      keterangan: 'Belum berstatus selesai',
    },
  ];
}

const LABEL_BACKUP = { SUKSES: 'Sukses', GAGAL: 'Gagal', BERJALAN: 'Berjalan' } as const;

async function ringkasAdmin(k: K): Promise<RingkasanBeranda[]> {
  const [hitung, backup] = await Promise.all([
    db.$queryRaw<{ total: number; aktif: number; bug: number; hari_ini: number }[]>`
      SELECT
        (SELECT count(DISTINCT u.id)::int FROM app_user u JOIN user_role r ON r.user_id = u.id
           WHERE r.periode_id = ${k.periodeId}::uuid) AS total,
        (SELECT count(DISTINCT u.id)::int FROM app_user u JOIN user_role r ON r.user_id = u.id
           WHERE r.periode_id = ${k.periodeId}::uuid AND u.is_active) AS aktif,
        (SELECT count(*)::int FROM laporan_bug WHERE status = 'BARU') AS bug,
        (SELECT count(*)::int FROM audit_log
           WHERE created_at >= (hari_ini_jakarta()::timestamp AT TIME ZONE 'Asia/Jakarta')) AS hari_ini
    `,
    db.backup.findFirst({
      where: { OR: [{ periode_id: k.periodeId }, { periode_id: null }] },
      select: { status: true, created_at: true, completed_at: true },
      orderBy: { created_at: 'desc' },
    }),
  ]);
  const h = hitung[0] ?? { total: 0, aktif: 0, bug: 0, hari_ini: 0 };
  const waktuBackup = backup
    ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' }).format(
        backup.completed_at ?? backup.created_at,
      )
    : null;
  return [
    {
      kunci: 'pengguna',
      label: 'Akun aktif',
      nilai: h.aktif,
      format: 'angka',
      lencana:
        h.total - h.aktif > 0
          ? { teks: `${angka(h.total - h.aktif)} nonaktif`, nada: 'netral' }
          : undefined,
      sorotan: `${angka(h.total)} pengguna di periode ini`,
      keterangan: 'Punya peran di periode aktif',
      href: '/admin/pengguna',
    },
    {
      kunci: 'bug',
      label: 'Laporan bug baru',
      nilai: h.bug,
      format: 'angka',
      lencana:
        h.bug > 0
          ? { teks: 'Perlu ditinjau', nada: 'perhatian' }
          : { teks: 'Kosong', nada: 'baik' },
      sorotan: h.bug > 0 ? 'Belum ditangani' : 'Tidak ada laporan baru',
      keterangan: 'Dari menu Lapor bug',
      href: '/admin/laporan-bug',
    },
    {
      kunci: 'backup',
      label: 'Backup terakhir',
      nilai: backup ? LABEL_BACKUP[backup.status] : 'Belum ada',
      format: 'teks',
      lencana: !backup
        ? { teks: 'Buat backup', nada: 'perhatian' }
        : backup.status === 'GAGAL'
          ? { teks: 'Periksa', nada: 'bahaya' }
          : undefined,
      sorotan: waktuBackup ?? 'Belum pernah dijalankan',
      keterangan: 'Otomatis setiap tanggal 1',
      href: '/admin/backup',
    },
    {
      kunci: 'audit',
      label: 'Aktivitas hari ini',
      nilai: h.hari_ini,
      format: 'angka',
      sorotan: 'Baris audit log tercatat',
      keterangan: 'Semua aksi, termasuk login',
      href: '/admin/audit',
    },
  ];
}

/** Empat kartu ringkasan untuk panel utama pengguna (peran paling atas di urutan panel). */
export async function muatRingkasan(
  panel: PanelDashboardKey,
  konteks: Konteks,
): Promise<RingkasanBeranda[]> {
  if (!konteks.periodeId) return [];
  const k = konteks as K;
  switch (panel) {
    case 'ketua':
      return ringkasKetua(k);
    case 'sekum':
      return ringkasSekum(k);
    case 'bendum':
      return ringkasBendum(k);
    case 'kadept':
      return ringkasKadept(k);
    case 'anggota':
      return ringkasAnggota(k);
    case 'bph':
      return ringkasBph(k);
    case 'admin':
      return ringkasAdmin(k);
  }
}

/**
 * Jumlah perubahan data per hari, 90 hari terakhir (zona Jakarta): seluruh pengurus dan milik
 * pengguna sendiri. Login dan cron tidak dihitung supaya grafik mencerminkan pekerjaan, bukan
 * kunjungan. Hanya jumlah yang keluar dari sini; isi audit log tetap di balik izin `audit.read`.
 */
export async function muatAktivitas(konteks: Konteks): Promise<TitikAktivitas[]> {
  if (!konteks.periodeId) return [];
  return db.$queryRaw<TitikAktivitas[]>`
    SELECT to_char(h.tgl, 'YYYY-MM-DD') AS tanggal,
           COALESCE(x.semua, 0)::int AS semua,
           COALESCE(x.saya, 0)::int AS saya
    FROM generate_series(hari_ini_jakarta() - 89, hari_ini_jakarta(), interval '1 day') AS h(tgl)
    LEFT JOIN (
      SELECT (a.created_at AT TIME ZONE 'Asia/Jakarta')::date AS tgl,
             count(*) AS semua,
             count(*) FILTER (WHERE a.user_id = ${konteks.sesi.userId}::uuid) AS saya
      FROM audit_log a
      WHERE a.created_at >= ((hari_ini_jakarta() - 89)::timestamp AT TIME ZONE 'Asia/Jakarta')
        AND a.periode_id = ${konteks.periodeId}::uuid
        AND a.aksi NOT IN ('LOGIN', 'LOGIN_GAGAL', 'LOGIN_TERTUNDA', 'LOGOUT', 'CRON')
      GROUP BY 1
    ) x ON x.tgl = h.tgl::date
    ORDER BY h.tgl
  `;
}
