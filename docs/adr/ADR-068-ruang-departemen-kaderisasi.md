# ADR-068 — Fitur Departemen Kaderisasi

|                     |                                                               |
| ------------------- | ------------------------------------------------------------- |
| **Status**          | Diterima                                                      |
| **Tanggal**         | 2026-11-16                                                    |
| **Diputuskan oleh** | Pemilik produk (`docs/ai/FITUR_DEPARTEMEN.md` § Kaderisasi)   |
| **Melengkapi**      | ADR-066 (Ruang Departemen), ADR-038 (Formulir)                |

## Keputusan

1. **Ruang Kaderisasi** (`/ruang/kaderisasi`), empat tab. Baca: pengurus Kaderisasi, Ketua, Wakil.
   Tulis: pengurus Kaderisasi. Lapis DB memakai `baca_ruang_dept('KAD')` / `anggota_dept('KAD')`.
   - **Arsip Kajian:** judul, topik, ringkasan, tanggal, dengan berkas PDF/DOCX ≤ 15 MB (jenis dicek dari
     isi, privat `arsip-kajian/`) dan/atau tautan. Minimal salah satu dari berkas, tautan, ringkasan.
     Kajian periode lampau tetap terlihat (arsip baca saja, INV-08). Di atasnya daftar form Kajian periode ini.
   - **Isu Nasional:** gabungan umpan RSS resmi Antara (terkini, politik), CNN Indonesia, Tempo,
     detikNews, Republika. Daftar sumber tetap di kode (bukan URL dari pengguna, jadi tidak ada SSRF),
     cache 30 menit per sumber, judul kembar antar-media dirapatkan. Saring tema (pendidikan, kebijakan &
     hukum, ekonomi, teknologi & data, lingkungan), media, dan kata kunci. Berita yang layak dikaji
     disimpan ke `bahan_isu` dan bisa dijadikan arsip kajian.
   - **Evaluasi Proker:** rekap otomatis form kategori EVALUASI milik proker Kaderisasi (KT1, LK, dst.)
     di periode aktif: jumlah responden, rerata tiap pertanyaan skala, indeks 0–100 (rerata skala yang
     dinormalkan; ≥ 80 baik, 60–79 cukup, < 60 perlu perhatian), dan lima saran terbaru tanpa nama.
   - **Data Mahasiswa:** tabel `mahasiswa` (NIM kunci, nama, tahun masuk, status). Impor Excel: baris
     judul dicari otomatis (kolom Nama, NIM, Tahun Masuk dalam urutan bebas; tahun ditebak dari NIM bila
     kolomnya tidak ada), NIM yang sudah ada diperbarui, baris rusak dilaporkan per nomor baris.
2. **Form kategori KAJIAN** (survei pendapat KBM): form organisasi (tanpa acara), jawaban anonim, dibuat
   pengurus Kaderisasi selain penulis organisasi yang sudah ada. `form_insert` (053) diperluas hanya
   untuk `kategori = 'KAJIAN' AND anggota_dept('KAD')`.
3. **Data mahasiswa tanpa trigger `fn_audit` per baris** (pengecualian INV-07 seperti aspirasi di
   ADR-066): impor ratusan baris akan menyalin nama dan NIM ke audit log yang terbaca Admin. Setiap
   mutasi dicatat aplikasi sebagai satu baris ringkasan tanpa isi (`{baru, diperbarui, dilewati}`).
   `arsip_kajian` dan `bahan_isu` tetap diaudit penuh (jadi 23 trigger `fn_audit`).
4. **Wisudawan Internal dicocokkan** dengan data mahasiswa (nama + angkatan, `cocokkanWisudawan`):
   Internal hanya melihat tanda "Terdata di Kaderisasi" dan angkatan yang terisi; NIM tidak dibuka ke
   Departemen Internal.
5. Data mahasiswa tidak pernah dikirim ke AI. Berkas Excel asli pemilik tidak di-commit.

## Konsekuensi

- Migrasi 057 belum diterapkan ke produksi; butuh izin pemilik. Setelah itu berkas
  `docs/Data_Mahasiswa_Informatika.xlsx` diimpor lewat tombol Impor Excel (atau oleh agen atas perintah
  pemilik).
- Umpan berita bergantung pada RSS media; sumber yang gagal disebut di layar dan dicoba lagi otomatis.
- Rekap evaluasi hanya muncul untuk form yang dibuat dari tab Formulir acara proker Kaderisasi.
