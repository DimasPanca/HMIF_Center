/**
 * Kelompok jenis lomba untuk filter daftar lomba (pure, aman untuk klien). Dicocokkan dari nama, bidang, dan
 * keterangan; urutan pengecekan = prioritas (lomba "Esai & KTI" masuk Esai).
 */
export type KodeKelompokLomba = 'ESAI' | 'KARYA_TULIS' | 'BISNIS' | 'TEKNOLOGI' | 'LAINNYA';

export const KELOMPOK_LOMBA: readonly { kode: KodeKelompokLomba; label: string }[] = [
  { kode: 'ESAI', label: 'Esai' },
  { kode: 'KARYA_TULIS', label: 'Karya tulis & paper' },
  { kode: 'BISNIS', label: 'Business plan' },
  { kode: 'TEKNOLOGI', label: 'Teknologi' },
  { kode: 'LAINNYA', label: 'Lainnya' },
];

const POLA: readonly [KodeKelompokLomba, RegExp][] = [
  ['ESAI', /\besai\b|\bessay/i],
  ['KARYA_TULIS', /karya tulis|\bl?kti\b|paper|ilmiah|jurnal|riset|research|poster ilmiah/i],
  ['BISNIS', /business|bisnis|\bbpc\b|startup|wirausaha|kewirausahaan|entrepreneur|pitch/i],
  [
    'TEKNOLOGI',
    /hackathon|pemrograman|programming|coding|ui\s*\/?\s*ux|\bdata\b|datathon|software|aplikasi|robot|cyber|\bctf\b|informatika|\bit\b|teknologi|game/i,
  ],
];

export function kelompokLomba(l: {
  nama: string;
  bidang: string;
  keterangan: string;
}): KodeKelompokLomba {
  const teks = `${l.nama} ${l.bidang} ${l.keterangan}`;
  return POLA.find(([, re]) => re.test(teks))?.[0] ?? 'LAINNYA';
}
