import type { Penyedia } from '@/lib/dhana/penyedia';

/**
 * Penyedia AI palsu untuk uji lokal/e2e (ADR-080). Aktif HANYA bila `DHANA_PENYEDIA=palsu` dan bukan
 * produksi; balasannya deterministik sehingga alur tanya → draf → konfirmasi bisa diuji tanpa kunci.
 */
export const palsuAktif = () => process.env.DHANA_PENYEDIA === 'palsu' && process.env.NODE_ENV !== 'production';

const formStudiBanding = {
  jenis: 'draf',
  aksi: 'form.buat',
  ringkasan: 'Form pendaftaran studi banding dengan 3 pertanyaan.',
  isi: {
    kategori: 'LAINNYA',
    judul: 'Pendaftaran Studi Banding',
    deskripsi: 'Form pendaftaran peserta studi banding HMIF.',
    struktur: {
      bagian: [
        {
          id: 'b1',
          judul: 'Data peserta',
          deskripsi: '',
          lanjut_ke: null,
          pertanyaan: [
            { id: 'q1', tipe: 'TEKS_SINGKAT', judul: 'Nama lengkap', deskripsi: '', wajib: true, opsi: {}, peran: null },
            { id: 'q2', tipe: 'TEKS_SINGKAT', judul: 'NIM', deskripsi: '', wajib: true, opsi: {}, peran: null },
            {
              id: 'q3',
              tipe: 'PILIHAN_GANDA',
              judul: 'Angkatan',
              deskripsi: '',
              wajib: true,
              opsi: { pilihan: [{ id: 'p1', label: '2023' }, { id: 'p2', label: '2024' }, { id: 'p3', label: '2025' }] },
              peran: null,
            },
          ],
        },
      ],
    },
  },
  rujukan: {},
};

function balas(teks: string): string {
  if (/jawaban:/i.test(teks)) return JSON.stringify(formStudiBanding);
  if (/studi banding/i.test(teks))
    return JSON.stringify({
      jenis: 'pertanyaan',
      pengantar: 'Biar form-nya pas, aku perlu tahu dua hal dulu ya.',
      butir: [
        { id: 'tujuan', tanya: 'Studi banding ke kampus mana?', tipe: 'teks', opsi: [], boleh_lainnya: true },
        { id: 'kuota', tanya: 'Perlu batas kuota peserta?', tipe: 'satu', opsi: ['Ya', 'Tidak'], boleh_lainnya: false },
      ],
    });
  if (/draf rab/i.test(teks)) return JSON.stringify({ jenis: 'draf', aksi: 'rab.buat', ringkasan: 'RAB', isi: {}, rujukan: {} });
  return JSON.stringify({ jenis: 'jawaban', teks: 'Halo dari penyedia palsu.' });
}

export const penyediaPalsu: Penyedia = {
  nama: 'palsu',
  tersedia: palsuAktif,
  async tanya(_sistem, pesan) {
    const terakhir = [...pesan].reverse().find((p) => p.peran === 'pengguna')?.teks ?? '';
    return { status: 200, jawaban: balas(terakhir) };
  },
};
