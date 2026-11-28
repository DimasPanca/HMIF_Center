/** Bentuk data mitra yang dikirim server ke panel Ruang Eksternal (lib/departemen/eksternal/mitra.ts). */
export interface BuktiTampil {
  id: string;
  jenis: 'COMVIS' | 'SPONSOR';
  kampus: string;
  keterangan: string;
  tautan: string;
  status: 'LULUS' | 'PERLU_CEK_MANUAL' | 'TERVERIFIKASI';
  kutipan: string | null;
}

export interface MitraTampil {
  id: string;
  nama: string;
  lokasi: string;
  bidang: string;
  situs: string | null;
  narahubung: string;
  catatan: string;
  status: 'DIKUNJUNGI' | 'REKOMENDASI';
  tanggal_kunjungan: string | null;
  untuk_comvis: boolean;
  untuk_sponsor: boolean;
  periode_lalu: boolean;
  bukti: BuktiTampil[];
}
