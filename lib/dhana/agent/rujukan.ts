import type { Konteks } from '@/lib/auth/guard';
import { db } from '@/lib/db/client';
import type { JenisRujukan } from '@/lib/dhana/agent/aksi';
import { acaraPanitia } from '@/lib/form/akses';

if (typeof window !== 'undefined') {
  throw new Error('lib/dhana/agent/rujukan.ts adalah modul server-only.');
}

/**
 * Daftar rujukan (nama + id) milik pengguna untuk Dhana agent (ADR-080). Model hanya diberi NAMA;
 * id dipetakan kembali oleh `petakanRujukan`. Lingkup: periode aktif; departemen/acara pengguna
 * kecuali pimpinan. Maksimal 50 per jenis.
 */
const BATAS = 50;
const PIMPINAN = ['ADMIN', 'KETUA', 'WAKIL', 'SEKUM'] as const;

type Opsi = { id: string; nama: string }[];

export async function muatRujukan(konteks: Konteks, jenis: readonly JenisRujukan[]): Promise<Record<JenisRujukan, Opsi>> {
  const semua = konteks.roles.some((r) => (PIMPINAN as readonly string[]).includes(r));
  const dept = konteks.departemenIds;
  const hasil: Record<JenisRujukan, Opsi> = { departemen: [], proker: [], kepanitiaan: [], ruangan: [], chart_gantt: [] };
  const mau = new Set(jenis);

  await Promise.all([
    mau.has('departemen') &&
      db.$queryRaw<Opsi>`
        SELECT id::text, nama FROM departemen
        WHERE is_active AND (${semua} OR id = ANY(${dept}::uuid[])) ORDER BY nama LIMIT ${BATAS}`.then((r) => (hasil.departemen = r)),
    mau.has('proker') &&
      db.$queryRaw<Opsi>`
        SELECT id::text, nama FROM proker
        WHERE periode_id = ${konteks.periodeId}::uuid AND (${semua} OR departemen_id = ANY(${dept}::uuid[]))
        ORDER BY nama LIMIT ${BATAS}`.then((r) => (hasil.proker = r)),
    mau.has('kepanitiaan') &&
      (async () => {
        const milik = semua ? [] : [...(await acaraPanitia(konteks.sesi.userId))];
        hasil.kepanitiaan = await db.$queryRaw<Opsi>`
          SELECT k.id::text, k.nama_acara AS nama FROM kepanitiaan k JOIN proker p ON p.id = k.proker_id
          WHERE p.periode_id = ${konteks.periodeId}::uuid AND (${semua} OR k.id = ANY(${milik}::uuid[]))
          ORDER BY k.nama_acara LIMIT ${BATAS}`;
      })(),
    mau.has('ruangan') &&
      db.$queryRaw<Opsi>`SELECT id::text, nama FROM ruangan WHERE is_active ORDER BY nama LIMIT ${BATAS}`.then((r) => (hasil.ruangan = r)),
    mau.has('chart_gantt') &&
      db.$queryRaw<Opsi>`
        SELECT id::text, judul AS nama FROM gantt_chart
        WHERE scope = 'DEPARTEMEN' AND periode_id = ${konteks.periodeId}::uuid AND (${semua} OR departemen_id = ANY(${dept}::uuid[]))
        ORDER BY judul LIMIT ${BATAS}`.then((r) => (hasil.chart_gantt = r)),
  ]);
  return hasil;
}
