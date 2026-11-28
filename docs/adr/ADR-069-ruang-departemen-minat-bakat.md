# ADR-069 — Fitur Departemen Minat dan Bakat

|                     |                                                                    |
| ------------------- | ------------------------------------------------------------------ |
| **Status**          | Diterima                                                           |
| **Tanggal**         | 2026-11-16                                                         |
| **Diputuskan oleh** | Pemilik produk (`docs/ai/FITUR_DEPARTEMEN.md` § Minat dan Bakat)   |
| **Melengkapi**      | ADR-066 (Ruang Departemen, tabel `lomba`)                          |

## Keputusan

1. **Ruang Minat dan Bakat** (`/ruang/minat-bakat`), dua tab. Baca: pengurus Minat dan Bakat, Ketua,
   Wakil. Tulis: pengurus Minat dan Bakat.
   - **Lomba Non-Akademik:** tabel `lomba` jenis `NON_AKADEMIK` (migrasi 055, tanpa perubahan) dengan
     panel yang sama seperti info lomba Internal: per bulan, cek sumber, ekspor Excel. Kategori bawaan
     "Regional" dan contoh isian wilayah Banten.
   - **Data Bakat:** tautan form per angkatan yang tinggal disalin ke grup angkatan, ringkasan (isian
     masuk, sudah dihubungi, per bidang sebagai penyaring), tabel dengan tindak lanjut Belum/Sudah
     (mencatat siapa yang menghubungi), catatan, dan ekspor Excel.
2. **Form publik `/bakat`** (tanpa akun, `?angkatan=` mengisi angkatan): nama, NIM, angkatan, bidang
   (olahraga, e-sport, musik & seni pertunjukan, seni rupa & desain, fotografi & videografi, menulis,
   lainnya), cabang, individu atau tim (nama tim + anggota ber-NIM, maks. 15), prestasi, portofolio,
   kontak opsional. Satu isian satu bakat; NIM + bidang + cabang yang sama ditolak sebagai ganda.
   - Dijaga validasi server, perangkap bot, dan pembatas laju per hash IP **40/jam** (lebih longgar
     dari aspirasi karena satu kelas bisa mengisi bersamaan dari wifi kampus).
   - Pengguna masuk tidak bisa menambah isian langsung (tidak ada `INSERT` untuk `authenticated`).
3. **Tanpa trigger `fn_audit`** di `bakat` (pengecualian INV-07, sama dengan data mahasiswa di ADR-068):
   nama, NIM, dan kontak tidak disalin ke audit log yang terbaca Admin. Tindak lanjut dan penghapusan
   dicatat aplikasi sebagai ringkasan tanpa isi.
4. Data bakat tidak dikirim ke AI.

## Konsekuensi

- Migrasi 058 belum diterapkan ke produksi; butuh izin pemilik bersama 055–057.
- Pencarian otomatis lomba non-akademik dari Instagram/web (Radar) belum dibuat; isian masih manual
  dengan validator sumber yang sudah ada.
