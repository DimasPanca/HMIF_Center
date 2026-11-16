/** Kalender hari penting Kominfo (ADR-070). Modul murni: dipakai server, panel, dan tes. */

export const JENIS_HARI = [
  'LIBUR_NASIONAL',
  'CUTI_BERSAMA',
  'PERINGATAN_NASIONAL',
  'INTERNASIONAL',
  'TEKNOLOGI',
] as const;
export type JenisHari = (typeof JENIS_HARI)[number];

export const INFO_JENIS: Record<
  JenisHari,
  { label: string; tone: 'danger' | 'warning' | 'primary' | 'info' | 'success' }
> = {
  LIBUR_NASIONAL: { label: 'Libur nasional', tone: 'danger' },
  CUTI_BERSAMA: { label: 'Cuti bersama', tone: 'warning' },
  PERINGATAN_NASIONAL: { label: 'Peringatan nasional', tone: 'primary' },
  INTERNASIONAL: { label: 'Hari internasional', tone: 'info' },
  TEKNOLOGI: { label: 'Hari teknologi', tone: 'success' },
};

export interface HariPenting {
  id: string;
  /** YYYY-MM-DD. Untuk entri berulang, tahunnya penanda saja. */
  tanggal: string;
  berulang: boolean;
  nama: string;
  jenis: JenisHari;
  catatan: string;
  sumber: string;
}

export interface KejadianHari extends HariPenting {
  /** Tanggal nyata di tahun yang diminta, YYYY-MM-DD. */
  pada: string;
}

const kabisat = (t: number) => (t % 4 === 0 && t % 100 !== 0) || t % 400 === 0;

/**
 * Kejadian hari penting dalam satu bulan (`bulan` = YYYY-MM). Entri berulang diproyeksikan ke tahun itu
 * (29 Februari dilewati di tahun bukan kabisat); entri bertanggal tetap hanya muncul di bulannya.
 */
export function kejadianBulan(data: readonly HariPenting[], bulan: string): KejadianHari[] {
  const [t, b] = bulan.split('-').map(Number) as [number, number];
  return data
    .flatMap((h): KejadianHari[] => {
      const [ht, hb, hh] = h.tanggal.split('-').map(Number) as [number, number, number];
      if (hb !== b) return [];
      if (!h.berulang) return ht === t ? [{ ...h, pada: h.tanggal }] : [];
      if (hb === 2 && hh === 29 && !kabisat(t)) return [];
      return [{ ...h, pada: `${t}-${String(hb).padStart(2, '0')}-${String(hh).padStart(2, '0')}` }];
    })
    .sort(
      (x, y) =>
        x.pada.localeCompare(y.pada) || JENIS_HARI.indexOf(x.jenis) - JENIS_HARI.indexOf(y.jenis),
    );
}

/** Kejadian dari `mulai` (YYYY-MM-DD) sampai `hari` hari ke depan, lintas bulan/tahun. */
export function kejadianMendatang(
  data: readonly HariPenting[],
  mulai: string,
  hari: number,
): KejadianHari[] {
  const awal = new Date(`${mulai}T00:00:00Z`);
  const akhir = new Date(awal.getTime() + hari * 864e5).toISOString().slice(0, 10);
  const bulanan = new Set<string>();
  for (
    let d = new Date(awal);
    d.toISOString().slice(0, 10) <= akhir;
    d.setUTCDate(d.getUTCDate() + 1)
  )
    bulanan.add(d.toISOString().slice(0, 7));
  return [...bulanan]
    .flatMap((b) => kejadianBulan(data, b))
    .filter((k) => k.pada >= mulai && k.pada <= akhir);
}

/** Sel kalender bulan: minggu dimulai Senin; `null` = sel kosong di luar bulan. */
export function selBulan(bulan: string): (string | null)[] {
  const [t, b] = bulan.split('-').map(Number) as [number, number];
  const pertama = new Date(Date.UTC(t, b - 1, 1));
  const jumlah = new Date(Date.UTC(t, b, 0)).getUTCDate();
  const geser = (pertama.getUTCDay() + 6) % 7;
  const sel: (string | null)[] = Array.from({ length: geser }, () => null);
  for (let h = 1; h <= jumlah; h++) sel.push(`${bulan}-${String(h).padStart(2, '0')}`);
  while (sel.length % 7) sel.push(null);
  return sel;
}

export function geserBulan(bulan: string, n: number): string {
  const [t, b] = bulan.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(t, b - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
