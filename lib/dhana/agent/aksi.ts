import type { z } from 'zod';

import { can, type Permission, type RoleCode } from '@/lib/auth/permissions';
import { aksiForm } from '@/lib/dhana/agent/aksi/form';
import { aksiGantt } from '@/lib/dhana/agent/aksi/gantt';
import { aksiKanban } from '@/lib/dhana/agent/aksi/kanban';
import { aksiKendala } from '@/lib/dhana/agent/aksi/kendala';
import { aksiLomba } from '@/lib/dhana/agent/aksi/lomba';
import { aksiNotulensi } from '@/lib/dhana/agent/aksi/notulensi';
import { aksiProker } from '@/lib/dhana/agent/aksi/proker';
import { aksiRuangan } from '@/lib/dhana/agent/aksi/ruangan';
import { aksiSurat } from '@/lib/dhana/agent/aksi/surat';

/**
 * Registri aksi Dhana agent (ADR-080). Aman di klien: hanya data + fungsi murni.
 *
 * Dhana HANYA boleh membuat hal yang terdaftar di sini, dan hanya bila `can(roles, izin)`. Aksi
 * keuangan dan administrasi (RAB, LPJ, nota, TOR, proposal, akun, pengurus, periode, backup, audit)
 * sengaja TIDAK PERNAH didaftarkan. Eksekusi tetap lewat route fitur biasa di peramban pengguna,
 * jadi guard, RLS, dan audit route tersebut tetap berlaku.
 */
export type KodeAksi =
  | 'form.buat'
  | 'proker.buat'
  | 'kanban.buat'
  | 'gantt.task'
  | 'kendala.buat'
  | 'notulensi.buat'
  | 'lomba.buat'
  | 'surat.draf'
  | 'ruangan.booking';

export type JenisRujukan = 'departemen' | 'proker' | 'kepanitiaan' | 'ruangan' | 'chart_gantt';
export const JENIS_RUJUKAN: readonly JenisRujukan[] = ['departemen', 'proker', 'kepanitiaan', 'ruangan', 'chart_gantt'];

export type NamaIzin = Permission;

/** Satu panggilan route. `{id}` di `url` dan di nilai teks `body` diganti `data.id` langkah pertama yang mengembalikan id. */
export interface LangkahPanggil {
  metode: 'POST' | 'PUT' | 'PATCH';
  url: string;
  body: unknown;
}

export interface RujukanAksi {
  medan: string;
  jenis: JenisRujukan;
  wajib: boolean;
}

export interface AksiDhana {
  kode: KodeAksi;
  label: string;
  izin: NamaIzin;
  /**
   * Syarat tambahan selain izin peran, dari kode departemen pengguna (mis. lomba: INT/RND/MIKAT).
   * Route tetap memeriksa hak sesungguhnya; ini hanya agar Dhana tidak menawarkan aksi mustahil.
   */
  syarat?: (kodeDept: readonly string[]) => boolean;
  /** Petunjuk untuk model: kapan aksi dipakai dan aturan isinya. */
  petunjuk: string;
  skemaAi: z.ZodType<Record<string, unknown>>;
  rujukan: RujukanAksi[];
  langkah(isi: Record<string, unknown>, rujukan: Record<string, string | null>): LangkahPanggil[];
  tautanHasil(id: string, rujukan?: Record<string, string | null>, isi?: Record<string, unknown>): string;
}

export type OpsiRujukan = Partial<Record<JenisRujukan, { id: string; nama: string }[]>>;

export const REGISTRI: Partial<Record<KodeAksi, AksiDhana>> = {
  'form.buat': aksiForm,
  'proker.buat': aksiProker,
  'kanban.buat': aksiKanban,
  'kendala.buat': aksiKendala,
  'gantt.task': aksiGantt,
  'notulensi.buat': aksiNotulensi,
  'lomba.buat': aksiLomba,
  'surat.draf': aksiSurat,
  'ruangan.booking': aksiRuangan,
};

/** Boleh-tidaknya pemegang `roles` (anggota departemen `kodeDept`) memakai `aksi`. */
export function bolehAksi(aksi: AksiDhana, roles: readonly RoleCode[], kodeDept: readonly string[] = []): boolean {
  return can(roles, aksi.izin) && (aksi.syarat ? aksi.syarat(kodeDept) : true);
}

/** Aksi yang boleh dipakai pemegang `roles` yang menjadi anggota departemen `kodeDept`. */
export function aksiUntuk(roles: readonly RoleCode[], kodeDept: readonly string[] = []): AksiDhana[] {
  return Object.values(REGISTRI).filter((a): a is AksiDhana => !!a && bolehAksi(a, roles, kodeDept));
}

const normal = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Model hanya melihat NAMA rujukan, tidak pernah id. Nama yang dipilih model dipetakan ke id
 * lewat daftar milik pengguna; nama karangan atau uuid mentah menjadi `null` (pengguna memilih
 * sendiri di kartu draf).
 */
export function petakanRujukan(dipilih: Record<string, string | null | undefined>, aksi: AksiDhana, opsi: OpsiRujukan): Record<string, string | null> {
  const hasil: Record<string, string | null> = {};
  for (const r of aksi.rujukan) {
    const nilai = dipilih[r.medan];
    if (!nilai || POLA_UUID.test(nilai.trim())) {
      hasil[r.medan] = null;
      continue;
    }
    const cari = normal(nilai);
    hasil[r.medan] = opsi[r.jenis]?.find((o) => normal(o.nama) === cari)?.id ?? null;
  }
  return hasil;
}
