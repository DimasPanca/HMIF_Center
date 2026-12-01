import type { StatusDesain, TingkatPrestasi } from '@/lib/departemen/prestasi/murni';

/** Bentuk data prestasi yang dikirim server ke panel Kominfo dan Internal (lib/departemen/prestasi/prestasi.ts). */
export interface PrestasiTampil {
  id: string;
  nama: string;
  nim: string;
  jurusan: string;
  tingkat: TingkatPrestasi;
  nama_prestasi: string;
  nama_kegiatan: string;
  penyelenggara: string;
  peringkat: string;
  pembimbing: string;
  url_penyelenggara: string | null;
  tema: string;
  kontak: string;
  ada_foto: boolean;
  ada_sertifikat: boolean;
  sertifikat_pdf: boolean;
  asal: 'FORM' | 'IMPOR';
  status_desain: StatusDesain;
  desain_oleh_nama: string | null;
  created_at: string;
}
