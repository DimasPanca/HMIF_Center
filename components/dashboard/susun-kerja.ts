/**
 * Menyusun tab "Daftar kerja" Beranda dari kartu dashboard per peran. Modul murni (tanpa DB dan
 * React) supaya bisa diuji langsung.
 */

import { can, type Permission, type RoleCode } from '@/lib/auth/permissions';

import {
  KARTU_ANGKA,
  KUNCI_KENDALA_KRITIS,
  type ItemDashboard,
  type KartuDashboard,
} from './types';

export interface TabKerja {
  kunci: string;
  judul: string;
  data: ItemDashboard[];
  href?: string;
}

/** Judul tab dibuat pendek; judul panjang dari kontrak API tetap dipakai di tempat lain. */
const JUDUL_TAB: Record<string, string> = {
  'approval-antrian': 'Antrean persetujuan',
  'aktivitas-terbaru': 'Aktivitas terbaru',
  'surat-terbit-bulan': 'Surat bulan ini',
  'notulensi-terakhir': 'Notulensi',
  'rab-rekap': 'Rekap RAB',
  'nota-verifikasi': 'Nota menunggu',
  'sisa-anggaran': 'Sisa anggaran',
  'proker-departemen': 'Proker departemen',
  'kendala-terbuka': 'Kendala terbuka',
  'deadline-terdekat': 'Tenggat terdekat',
  'tugas-saya': 'Tugas saya',
  'kendala-saya': 'Kendala saya',
  'ringkasan-departemen': 'Per departemen',
  'kendala-lintas': 'Kendala terbuka',
  'audit-terbaru': 'Audit log',
};

/** Halaman "Lihat semua" tiap tab, hanya bila pengguna berhak membukanya. */
const TUJUAN: Record<string, { href: string; syarat: Permission }> = {
  'approval-antrian': { href: '/proker/approval', syarat: 'proker.approve' },
  'aktivitas-terbaru': { href: '/admin/audit', syarat: 'audit.read' },
  'surat-terbit-bulan': { href: '/surat', syarat: 'surat.read' },
  'notulensi-terakhir': { href: '/sekretariat/notulensi', syarat: 'notulensi.read' },
  'rab-rekap': { href: '/acara', syarat: 'kepanitiaan.read' },
  'nota-verifikasi': { href: '/keuangan/nota/verifikasi', syarat: 'nota.verify' },
  'sisa-anggaran': { href: '/acara', syarat: 'kepanitiaan.read' },
  'proker-departemen': { href: '/proker', syarat: 'proker.read' },
  'kendala-terbuka': { href: '/departemen/kendala', syarat: 'kendala.read' },
  'deadline-terdekat': { href: '/departemen/kanban', syarat: 'kanban.read' },
  'tugas-saya': { href: '/departemen/kanban', syarat: 'kanban.read' },
  'kendala-saya': { href: '/departemen/kendala', syarat: 'kendala.read' },
  'ringkasan-departemen': { href: '/proker/gantt', syarat: 'master_gantt.read' },
  'kendala-lintas': { href: '/departemen/kendala', syarat: 'kendala.read' },
  'audit-terbaru': { href: '/admin/audit', syarat: 'audit.read' },
};

export interface SusunanKerja {
  /** `null` = pengguna bukan pemantau kendala kritis (strip tidak ditampilkan). */
  kritis: ItemDashboard[] | null;
  tab: TabKerja[];
}

/**
 * - Kartu yang sama dari dua peran hanya muncul sekali (urutan panel pertama menang).
 * - Kartu angka sudah diwakili kartu ringkasan, jadi tidak menjadi tab.
 * - Kendala kritis dipisah menjadi strip yang selalu terlihat.
 * - Kartu yang seluruh isinya sudah tampil di tab sebelumnya tidak diulang (mis. "Tenggat
 *   terdekat" Anggota adalah bagian dari "Tugas saya").
 */
export function susunKerja(
  kartu: readonly KartuDashboard[],
  roles: readonly RoleCode[],
): SusunanKerja {
  const terlihat = new Set<string>();
  const sudahTampil = new Set<string>();
  const tab: TabKerja[] = [];
  let kritis: ItemDashboard[] | null = null;

  for (const k of kartu) {
    if (terlihat.has(k.kunci)) continue;
    terlihat.add(k.kunci);
    if (!k.tersedia) continue;
    if (k.kunci === KUNCI_KENDALA_KRITIS) {
      kritis = k.data;
      continue;
    }
    if (KARTU_ANGKA.has(k.kunci)) continue;
    if (k.data.length > 0 && k.data.every((d) => sudahTampil.has(d.id))) continue;
    for (const d of k.data) sudahTampil.add(d.id);

    const tujuan = TUJUAN[k.kunci];
    tab.push({
      kunci: k.kunci,
      judul: JUDUL_TAB[k.kunci] ?? k.judul,
      data: k.data,
      href: tujuan && can(roles, tujuan.syarat) ? tujuan.href : undefined,
    });
  }
  return { kritis, tab };
}
