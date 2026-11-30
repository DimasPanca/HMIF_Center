# ADR-073 — Radar lomba otomatis dari internet

|                     |                                                                                   |
| ------------------- | --------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                          |
| **Tanggal**         | 2026-11-30                                                                        |
| **Diputuskan oleh** | Pemilik produk ("informasi lomba itu harus ada, scrape dari internet, dari mana-mana, jangan kita yang menambah manual") |
| **Melengkapi**      | ADR-066 (tabel `lomba`, status `KANDIDAT_AI` yang sudah disiapkan), ADR-071 (RnD) |

## Konteks

Daftar lomba Internal, RnD, dan Minat dan Bakat selama ini diisi tangan. Tabel `lomba` sudah punya status
`KANDIDAT_AI` dan kolom `validasi` untuk temuan otomatis, tetapi belum ada pengisinya.

## Sumber yang dinilai

| Sumber | Hasil uji 2026-11-30 | Dipakai |
| --- | --- | --- |
| infolomba.id `/events?peserta=5&sort=Deadline&kategori=…` | HTML server, kartu terstruktur (nama, peserta, biaya, lokasi, periode, penyelenggara); robots.txt kosong | Ya |
| Devpost `/api/hackathons?status[]=open` | JSON publik, 150 hackathon terbuka; disaring yang online | Ya |
| Bing News RSS | Tautan langsung ke penerbit, halaman bisa dibuka dan tenggat dibaca dari teksnya | Ya |
| Google News RSS | Tautan berupa pengalihan Google yang tidak bisa dibuka server | Tidak |
| infolombait.com (Blogger) | Feed hidup tetapi tulisan terakhir Juni 2026 | Tidak |
| eventkampus.com | Acara terakhir 2023–2024 | Tidak |
| Instagram (akun info lomba) | Wajib login, melanggar ketentuan bila di-scrape | Tidak |
| `load-event-2` infolomba.id (halaman berikutnya) | Menolak permintaan tanpa sesi peramban | Tidak |

## Keputusan

1. `lib/radar/lomba-otomatis.ts` mengambil ketiga sumber, membuang lomba yang tenggatnya lewat (Devpost:
   kurang dari 3 hari lagi), dan memasukkan sisanya ke `lomba` periode aktif dengan status `KANDIDAT_AI`
   dan `validasi.asal` = situs asal. Paling banyak 80 baris baru per putaran.
2. Jenis: halaman kategori infolomba.id menentukan AKADEMIK/NON_AKADEMIK; selain itu kata kunci
   olahraga/seni/e-sport (`jenisLombaDari`). Devpost selalu AKADEMIK dan Internasional.
3. Duplikat dicegah dengan `kunciDuplikat(nama)` dan tautan, dibandingkan dengan SEMUA baris periode
   termasuk yang `DITOLAK`. Menghapus temuan otomatis kini menandainya `DITOLAK` (tidak tampil, tidak
   diambil lagi); lomba isian manual tetap terhapus.
4. Berjalan setiap hari lewat cron `/api/cron/harian` (`after()`, `lib/radar/harian.ts`) dan lewat tombol
   "Cari lomba terbaru" (`POST /api/lomba/radar`, pengurus INT/RND/MIKAT, 6 kali per jam).
5. Robot memperkenalkan diri (`HMIF-Center-Radar/1.0`), berjalan berurutan dengan jeda, dan membuka
   halaman berita lewat `ambilSumber` (host internal ditolak, pengalihan diperiksa ulang).
6. Tidak memakai AI: semua pengurai berbasis struktur halaman dan pola tanggal, diuji unit
   (`lib/radar/__tests__/urai-lomba.test.ts`).

## Akibat

- Tidak ada migrasi: kolom dan status sudah ada sejak 055.
- Hasil bergantung pada struktur infolomba.id dan Devpost; bila berubah, pengurai mengembalikan daftar
  kosong dan sumbernya tercatat di `sumberGagal` (tidak merusak data).
- Pengurus tetap memutuskan: temuan otomatis berlabel "Otomatis · <situs>" sampai ditandai terverifikasi
  atau ditolak.
