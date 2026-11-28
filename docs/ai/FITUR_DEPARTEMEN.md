# Fitur Khusus Departemen: Keputusan Pemilik

**Status:** keputusan pemilik 2026-11-15. Keenam Ruang Departemen sudah dibuat dan diuji di DB Testing
(ADR-066 sampai ADR-071, migrasi 055–060), belum diterapkan ke produksi. Belum dibuat: Mesin Radar (pencarian
AI) dan generator proposal Word. Setiap tabel baru dan dependency baru dicatat di ADR.

## Keputusan umum

- Setiap departemen mendapat menu **Ruang Departemen** di sidebar. Ketua dan Wakil ikut bisa membaca; Data
  Aspirasi punya aturan khusus (lihat Internal).
- Urutan pengerjaan: Internal, Eksternal, Kaderisasi, Minat dan Bakat, Kominfo, Riset and Development.
- **Mesin Radar** dipakai bersama semua fitur pencarian data: sumber → AI mengekstrak → validator → antrean
  kandidat → disetujui pengurus.
  - Sumber: situs web dan RSS, pencarian lewat AI (mis. Google Search *grounding* Gemini), dan tombol
    "tempel tautan, caption, atau poster" supaya AI mengisi kolomnya.
  - Instagram tidak di-scrape (melanggar aturan Instagram dan diblokir). Info dari Instagram masuk lewat tombol
    tempel.
- **Validator:**
  1. Wajib ada tautan sumber.
  2. Server membuka tautan itu dan memastikan nama perusahaan, kampus, lomba, atau tanggal benar-benar tertulis
     di sana.
  3. Deadline harus di masa depan, entri dobel ditolak.
  4. Entri baru berstatus **Kandidat AI**, menjadi **Terverifikasi** hanya setelah pengurus mengklik setuju.
  5. Sumber yang tidak bisa dibuka server (mis. dijaga Cloudflare) ditandai "perlu cek manual".
- **AI:** rantai penyedia ADR-063 (Gemini → Groq → OpenRouter) diperluas dengan penyedia gratis lain bila perlu
  (kunci didaftarkan pemilik). Pekerjaan AI dijalankan di cron harian dan hasilnya disimpan, bukan setiap
  halaman dibuka. Repo `awesome-free-llm-apis` hanya daftar penyedia; batas kuota tetap ada.
- **Data pribadi tidak pernah dikirim ke AI:** aspirasi, data mahasiswa, data bakat. Penyedia gratis bisa
  memakai isi permintaan untuk melatih model.

## Kaderisasi

| Fitur | Keputusan |
|---|---|
| Arsip kajian | Unggah dan cari dokumen kajian |
| Form kajian | Kategori baru **Kajian** di form builder (survei pendapat KBM tentang suatu isu) |
| Isu nasional | Radar dari sumber berita nasional, sebagai bahan kajian |
| Evaluasi proker | Rekap hasil form kategori Evaluasi dari proker Kaderisasi (KT1, LK) |
| Data mahasiswa | Diimpor ke database dari `D:\Software\HMIF_Center\docs\Data_Mahasiswa_Informatika.xlsx`. Isinya Sheet1 dengan kolom Nama, NIM, Tahun Masuk: 643 baris, angkatan 2021 sampai 2026, tanpa kolom kontak. File tidak di-commit (data pribadi). Akses: Kaderisasi, Ketua, Wakil. |

## Kominfo

| Fitur | Keputusan |
|---|---|
| Rekomendasi konten | Radar: tren teknologi, kasus kebocoran data, berita teknologi yang layak dijadikan konten |
| Kalender hari besar | Libur nasional, hari peringatan nasional, hari besar keagamaan, hari internasional, dan hari-hari bertema teknologi. Daftar bisa diedit. |
| Aset | Logo kabinet, logo HMIF, logo Untirta, palet warna, dll. Kominfo mengunggah, semua pengurus bisa mengunduh. File menunggu dari pemilik. |

## Eksternal

| Fitur | Keputusan |
|---|---|
| Perusahaan yang pernah dikunjungi | Diisi manual; awal: Huawei Indonesia, GDP Labs |
| Rekomendasi company visit | Perusahaan relevan Informatika (contoh: CDCI, ISC Tower). Kolom mengikuti contoh pemilik: Perusahaan (dan lokasi), Narahubung resmi, Kampus yang pernah comvis (dengan tautan), Catatan. Narahubung hanya kontak resmi publik (email atau telepon korporat). |
| Rekomendasi sponsor | **Wajib** ada contoh kampus yang pernah disponsori, dengan tautan bukti. Tanpa bukti, entri ditolak. |
| Arsip proposal | Proposal sponsor, studi banding, company visit |
| Proposal dari isian | Fitur pengembangan: buat kerangka dulu. Contoh dokumen Word menyusul dari pemilik. Generator LPJ/TOR/proposal acara sudah ada (`lib/lpj/generate.ts`). |

## Internal

| Fitur | Keputusan |
|---|---|
| Data Aspirasi | Form publik untuk KBM Informatika, anonim, dengan kolom kontak opsional. **Hanya Kadept Internal dan Ketua** yang bisa membaca; Admin, BPH, Wakil, dan Sekum tidak. Isi dienkripsi sehingga tidak terbaca di backup, tidak tercatat di audit log, tidak dikirim ke AI. Perubahan peran yang membuka akses aspirasi memberi notifikasi ke Ketua. |
| Evaluasi rapat | Form yang diisi anggota Internal, langsung masuk tabel: Departemen (yang rapatnya dievaluasi), Tempat dan tanggal rapat, Poin yang ingin disampaikan, Catatan evaluasi |
| Informasi lomba | Lomba akademik teknologi tingkat nasional, termasuk esai. Filter per bulan, ekspor Excel bergaya contoh pemilik (NO, NAMA KEGIATAN, KATEGORI, BIDANG, PENYELENGGARA, KETERANGAN, DEADLINE / DISEBARKAN, LINK PENDAFTARAN, CATATAN). |
| Wisudawan | Untuk proker penjemputan wisudawan: daftar per gelombang dan status sudah/belum dihubungi. Situs `wisuda.untirta.ac.id` dijaga Cloudflare (akses otomatis ditolak 403), jadi tidak dicek otomatis. Pengurus memilih gelombang dan prodi 3337 Informatika, menyalin tabelnya (No, Nama Lengkap, Jenis Kelamin, Angkatan), lalu menempelkannya; sistem mencocokkan nama dengan data mahasiswa. |

## Riset and Development

| Fitur | Keputusan |
|---|---|
| FGD | Rekomendasi topik forum dari isu teknologi terbaru (Radar) |
| Mentoring lomba | Lomba teknologi nasional bergengsi: hackathon, ML, AI, web dev. Sumber dari daftar penyelenggara tepercaya yang bisa diedit (Gemastik, KMIPN, Compfest, Hology, Arkavidia, dll.). Departemen memilih **1 lomba per bulan**, dan hanya lomba dengan deadline minimal H-15 yang bisa dipilih. |

## Minat dan Bakat

| Fitur | Keputusan |
|---|---|
| Lomba non-akademik | Wilayah Banten: olahraga, seni, e-sport, fotografi, desain |
| Pendataan bakat | Form publik yang disebar per angkatan: nama, NIM, angkatan, bidang, prestasi, tautan portofolio, individu atau tim (dengan anggota). Tabel dengan tindak lanjut sudah/belum, catatan, dan siapa yang menghubungi. |

## Yang masih ditunggu

- **Database uji terpisah** sebelum migrasi pertama. Proyek Supabase kedua belum bisa dibuat karena batas
  akun gratis. Pilihannya: jeda proyek lain yang tidak dipakai, atau Supabase lokal lewat Docker Desktop.
- File aset Kominfo.
- Contoh dokumen Word proposal sponsor, studi banding, dan company visit.
