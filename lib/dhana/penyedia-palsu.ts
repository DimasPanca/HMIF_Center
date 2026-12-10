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

/** "draf <aksi> <judul>" → draf aksi itu dengan judul dari pesan (rujukan dibiarkan kosong). */
function drafAksi(teks: string): string | null {
  const m = /draf (kanban|kendala|proker|gantt|notulensi|surat|ruangan|lomba)\s*(.*)$/i.exec(teks.trim());
  if (!m) return null;
  const judul = m[2]!.trim() || `Uji ${m[1]}`;
  const isi: Record<string, Record<string, unknown>> = {
    kanban: { aksi: 'kanban.buat', isi: { judul, deskripsi: 'Dibuat lewat Dhana.', prioritas: 'TINGGI', deadline: '2028-01-10' } },
    kendala: { aksi: 'kendala.buat', isi: { judul, deskripsi: 'Sponsor belum membalas dua minggu.', prioritas: 'SEDANG' } },
    proker: { aksi: 'proker.buat', isi: { kategori: 'RESPONSIF', nama: judul, tujuan: 'Uji Dhana', tanggal_hari_h_mulai: '2028-05-10', tanggal_hari_h_selesai: '2028-05-10' } },
    notulensi: {
      aksi: 'notulensi.buat',
      isi: { judul, tanggal: '2028-02-01', waktu_mulai: '19:00', waktu_selesai: '21:00', ringkasan: 'Membahas rundown.\n\nMembahas konsumsi.', keputusan: ['Acara tanggal 20 Maret'], action_items: [{ tugas: 'Survei tempat' }] },
    },
    surat: { aksi: 'surat.draf', isi: { jenis: 'PENGAJUAN', perihal: judul, tujuan_nama: 'Dekan Fakultas Teknik', isi_surat: 'Paragraf pertama.\n\nParagraf kedua.' } },
    ruangan: { aksi: 'ruangan.booking', isi: { kegiatan: judul, tanggal: '2028-02-02', waktu_mulai: '13:00', waktu_selesai: '15:00', jumlah_peserta: 30 } },
    lomba: {
      aksi: 'lomba.buat',
      // "draf lomba NON_AKADEMIK <judul>" memilih jenis non-akademik.
      isi: {
        jenis: /^NON_AKADEMIK\b/.test(judul) ? 'NON_AKADEMIK' : 'AKADEMIK',
        nama: judul.replace(/^(NON_)?AKADEMIK\s*/, ''),
        penyelenggara: 'Penyelenggara Uji',
        tautan: 'https://contoh.test/lomba',
      },
    },
    gantt: {
      aksi: 'gantt.task',
      isi: {
        grup: judul,
        tasks: [
          { nama: 'Cari pembicara', tanggal_mulai: '2028-01-01', tanggal_selesai: '2028-01-07' },
          { nama: 'Publikasi', tanggal_mulai: '2028-01-08', tanggal_selesai: '2028-01-15', is_milestone: true },
        ],
      },
    },
  };
  const d = isi[m[1]!.toLowerCase()]!;
  return JSON.stringify({ jenis: 'draf', aksi: d.aksi, ringkasan: `Draf ${m[1]} ${judul}.`, isi: d.isi, rujukan: {} });
}

function balas(teks: string): string {
  const aksi = drafAksi(teks);
  if (aksi) return aksi;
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

export const DRAF_LOMBA_PALSU = {
  nama: 'Lomba Poster Palsu Uji',
  penyelenggara: 'Universitas Uji',
  bidang: 'Desain grafis',
  kategori: 'Nasional',
  tenggat: '2027-01-20',
  tenggat_teks: '20 Januari 2027',
  tautan: 'https://lomba-uji.example/daftar',
  keterangan: 'Hadiah total Rp5 juta. Gratis biaya pendaftaran.',
  // ADR-085: kolom detail + keyakinan.
  hadiah: 'Total Rp5 juta',
  sasaran: 'Mahasiswa aktif D3/S1',
  keyakinan: 0.9,
  mahasiswa: true,
};

/** Ringkasan rapat palsu (ADR-084) untuk e2e Rapat Daring. */
export const RINGKASAN_RAPAT_PALSU = {
  ringkasan: 'Ringkasan palsu: rapat uji membahas jadwal kegiatan.',
  keputusan: ['Jadwal baru disetujui'],
  action_items: [{ tugas: 'Kirim undangan', pic_nama: null, deadline: null }],
};

export const penyediaPalsu: Penyedia = {
  nama: 'palsu',
  tersedia: palsuAktif,
  async tanya(sistem, pesan) {
    // Info lomba hybrid (ADR-082): draf tetap untuk e2e.
    if (sistem.includes('EKSTRAK_LOMBA')) return { status: 200, jawaban: JSON.stringify(DRAF_LOMBA_PALSU) };
    if (sistem.includes('RINGKAS_RAPAT')) return { status: 200, jawaban: JSON.stringify(RINGKASAN_RAPAT_PALSU) };
    const terakhir = [...pesan].reverse().find((p) => p.peran === 'pengguna')?.teks ?? '';
    return { status: 200, jawaban: balas(terakhir) };
  },
};
