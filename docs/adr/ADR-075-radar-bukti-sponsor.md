# ADR-075 — Radar bukti sponsor dan company visit

|                     |                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                            |
| **Tanggal**         | 2026-11-30                                                                          |
| **Diputuskan oleh** | Pemilik produk ("perusahaan hanya tampil sebagai rekomendasi sponsor bila punya bukti kampus lain pernah disponsori, dan halaman buktinya sudah dicek server atau pengurus — scrape dari internet sebisa mungkin") |
| **Melengkapi**      | ADR-067 (mitra & bukti kampus, `sponsorSah`), ADR-073 (radar lomba)                 |

## Keputusan

1. `lib/radar/sponsor-otomatis.ts` mencari berita lewat Bing News dengan 10 kueri tetap (acara mahasiswa
   yang disponsori, kunjungan industri / company visit), membuka setiap halaman lewat `ambilSumber`, dan
   mengurai pasangan (perusahaan, kampus) dengan `ekstrakSponsor` (`lib/radar/urai-sponsor.ts`).
2. Perusahaan dikenali hanya bila berbentuk "PT …" (dipotong supaya teks menu situs tidak ikut) atau merek
   korporat yang ada di daftar. Singkatan ambigu (BSI, Dana, HP, …) sengaja tidak dimasukkan. Kerja sama
   atau MoU kampus–perusahaan TIDAK dihitung sebagai sponsor. Kampus sendiri (Untirta) tidak dihitung.
3. Dibuang: teks footer situs (copyright, redaksi, "powered by"), dan perusahaan yang namanya sama dengan
   situs penerbit berita.
4. Pemeriksaan server: nama perusahaan DAN nama kampus wajib tertulis di halaman (`cariIstilah`).
   - **Bukti kuat** (perusahaan ≤ 100 karakter setelah kata kunci di kalimat yang sama, kampus ≤ 600
     karakter dari kata kunci) disimpan `LULUS` → langsung berlaku untuk `sponsorSah`.
   - **Bukti lemah** disimpan `PERLU_CEK_MANUAL` → tampil di "Menunggu bukti" sampai pengurus menekan
     "Sudah saya cek" (`TERVERIFIKASI`).
   Kutipan kalimat sumber disimpan di `validasi.bukti` dan tampil saat tautan bukti disorot.
5. Perusahaan baru dibuat `asal = 'KANDIDAT_AI'` (lencana "Ditemukan otomatis"). Menghapusnya mengubah
   `asal` menjadi `DITOLAK` (migrasi `062_mitra_ditolak.sql`): tidak tampil dan tidak diberi bukti lagi.
6. Berjalan setiap hari bersama radar lomba (`lib/radar/harian.ts`) dan lewat tombol "Cari bukti
   otomatis" (`POST /api/departemen/eksternal/radar`, pengurus Eksternal, 4 kali per jam).

## Akibat

- Hasil per putaran kecil (uji 2026-11-30: 55 berita, 47 terbuka, 3 bukti), tetapi terkumpul setiap hari
  dan tidak membuka ulang tautan yang sudah menjadi bukti.
- Migrasi 062 perlu diterapkan ke database produksi; tanpa itu menolak temuan otomatis gagal karena
  constraint `asal`.
- Tidak memakai AI; pola dan daftar merek bisa diperluas tanpa mengubah aturan tampil.
