# ADR-070 — Fitur Departemen Kominfo

|                     |                                                             |
| ------------------- | ----------------------------------------------------------- |
| **Status**          | Diterima                                                    |
| **Tanggal**         | 2026-11-16                                                  |
| **Diputuskan oleh** | Pemilik produk (`docs/ai/FITUR_DEPARTEMEN.md` § Kominfo)    |
| **Melengkapi**      | ADR-066 (Ruang Departemen), ADR-068 (pembaca RSS)           |

## Keputusan

1. **Ruang Kominfo** (`/ruang/kominfo`), tiga tab. Baca: pengurus Kominfo, Ketua, Wakil. Tulis: pengurus Kominfo.
   - **Ide Konten:** umpan berita teknologi dari RSS Antara Tekno, CNN Indonesia Teknologi, detikInet, Tempo
     Tekno, The Hacker News, BleepingComputer, TechCrunch (daftar tetap di kode). Saring tema: keamanan &
     kebocoran data, AI, gadget, startup, developer, kebijakan digital. Berita bisa dijadikan ide; papan Ide →
     Dijadwalkan (wajib tanggal tayang) → Terbit (tautan postingan). Format: feed, carousel, reels, story, artikel.
   - **Kalender:** grid bulan (Senin di kiri) berisi hari penting dan konten terjadwal, daftar bulan berjalan,
     dan "30 hari ke depan". Saring per jenis: libur nasional, cuti bersama, peringatan nasional, hari
     internasional, hari teknologi. Daftar bisa ditambah, diubah, dihapus Kominfo.
   - **Aset:** galeri yang sama dengan halaman `/aset`.
2. **Kalender `hari_penting`** adalah data induk lintas periode yang dibaca semua pengurus. Entri berulang
   disimpan bertahun penanda 2000 (29 Februari hanya tampil di tahun kabisat). Isian awal: hari tetap tahunan
   (libur, peringatan nasional termasuk Hari Jadi Provinsi Banten, hari internasional, hari teknologi) dan
   seluruh libur berpindah serta cuti bersama 2027 dari SKB 3 Menteri Nomor 1205, 3, 2 Tahun 2026 (sumber:
   setneg.go.id, 15 September 2026). Hari keagamaan tahun berikutnya ditambahkan Kominfo dari SKB baru.
3. **Aset desain** (`/aset`, menu Bantuan "Aset desain" untuk semua peran): Kominfo mengunggah PNG, JPG, WEBP,
   SVG, PDF, ZIP, TTF, OTF ≤ 25 MB atau menyimpan palet warna tanpa berkas (satu warna per baris
   "Nama #RRGGBB"; klik warna menyalin kodenya). Semua pengurus mengunduh.
   - Berkas privat di prefiks `aset-desain/` (prefiks `aset/` sudah dipakai bucket publik untuk stempel).
   - Jenis dicek dari isi. SVG ditolak bila memuat `<script>`, penangan event `on…=`, `javascript:`, atau
     `foreignObject`, dan semua respons berkas memakai CSP `default-src 'none'; sandbox` serta `nosniff`.
     Pratinjau inline hanya untuk gambar.
4. Pembaca RSS dipindah ke `lib/radar/rss.ts` dan dipakai bersama isu nasional Kaderisasi.

## Konsekuensi

- Migrasi 059 belum diterapkan ke produksi; butuh izin pemilik bersama 055–058.
- File aset resmi (logo kabinet, logo HMIF, logo Untirta, palet) masih ditunggu dari pemilik.
- Rekomendasi konten masih berbasis RSS + saring kata kunci; peringkasan AI (Radar) menyusul lewat cron.
