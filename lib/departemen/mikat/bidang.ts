/** Bidang bakat (ADR-069). Modul murni: dipakai form publik, panel, dan layanan server. */

export const BIDANG_BAKAT = [
  'OLAHRAGA',
  'ESPORT',
  'SENI_MUSIK',
  'SENI_RUPA_DESAIN',
  'FOTOGRAFI_VIDEO',
  'MENULIS',
  'LAINNYA',
] as const;
export type BidangBakat = (typeof BIDANG_BAKAT)[number];

export const LABEL_BIDANG: Record<BidangBakat, string> = {
  OLAHRAGA: 'Olahraga',
  ESPORT: 'E-sport',
  SENI_MUSIK: 'Musik & seni pertunjukan',
  SENI_RUPA_DESAIN: 'Seni rupa & desain',
  FOTOGRAFI_VIDEO: 'Fotografi & videografi',
  MENULIS: 'Menulis & sastra',
  LAINNYA: 'Lainnya',
};

/** Contoh cabang per bidang, untuk placeholder form. */
export const CONTOH_CABANG: Record<BidangBakat, string> = {
  OLAHRAGA: 'Futsal, badminton, basket…',
  ESPORT: 'Mobile Legends, Valorant, PUBG Mobile…',
  SENI_MUSIK: 'Vokal, gitar, band, tari…',
  SENI_RUPA_DESAIN: 'Ilustrasi, desain poster, UI…',
  FOTOGRAFI_VIDEO: 'Fotografi, videografi, editing…',
  MENULIS: 'Esai, puisi, cerpen…',
  LAINNYA: 'Tulis bakatnya…',
};

/** Angkatan aktif yang lazim mengisi: tahun ini mundur enam tahun. */
export function daftarAngkatan(tahunIni = new Date().getFullYear()): number[] {
  return Array.from({ length: 7 }, (_, i) => tahunIni - i);
}
