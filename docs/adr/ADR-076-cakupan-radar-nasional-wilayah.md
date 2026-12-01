# ADR-076 — Cakupan radar: lomba nasional, wilayah Banten–Bandung, sumber kampus

|                     |                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                            |
| **Tanggal**         | 2026-12-01                                                                          |
| **Diputuskan oleh** | Pemilik produk (pesan 2026-12-01)                                                   |
| **Mengubah**        | ADR-073 (radar lomba), ADR-075 (radar sponsor)                                      |

## Keputusan

1. **Lomba akademik (Internal, RnD): paling tinggi skala nasional.** Devpost (hackathon internasional)
   dihapus sebagai sumber; temuan berlabel internasional tidak dimasukkan. infolomba.id (situs akun
   Instagram @infolomba) menjadi sumber utama, ditambah Bing News dengan kueri "nasional".
2. **Lomba non-akademik (Minat dan Bakat): luring hanya di Banten–Jabodetabek–Bandung.** Kartu
   infolomba.id hanya bertuliskan "Online/Offline", dan filter lokasi situs itu tidak bekerja lewat GET,
   jadi server membuka halaman detail setiap lomba non-akademik dan mencari nama kota terjangkau
   (`lib/radar/wilayah.ts`). E-sport dan lomba yang seluruhnya daring diterima dari mana saja.
   Kategori disimpan `Regional` untuk lomba luring di wilayah itu.
3. **Rekomendasi perusahaan/sponsor: sumber situs kampus dan himpunan.** Fitur cari WordPress lewat feed
   (`/?s=<kata>&feed=rss2`) dibaca dari HIMTI Binus, Binus, UMN, UPH, Telkom University, dan Polban dengan
   kata "sponsor", "company visit", "kunjungan industri". Kampusnya pasti dari situs itu. Bing News tetap
   dipakai dengan kueri Jakarta/Tangerang/Bandung.
4. **Wilayah perusahaan:** disimpan hanya bila kota Banten–Jabodetabek–Bandung tertulis di sekitar
   namanya, perusahaan adalah merek dikenal (kantor pusat Jakarta/Bandung), atau tulisan berasal dari
   situs kampus di wilayah itu dan tidak menyebut kota jauh (Semarang, Malang, Kudus, …). Kota disimpan
   di `mitra_perusahaan.lokasi`; tampilan mendahulukan Jakarta, lalu Banten, lalu Jawa Barat.
5. **Keterangan relevan, label sederhana:** bukti radar berketerangan judul tulisan sumber (nama acara),
   mitra tanpa catatan teknis; lencana "Data otomatis" menggantikan "Ditemukan otomatis"/"Otomatis ·
   situs". Nama perusahaan dipotong di kata yang bukan nama (Published, Pada, Foto, …), sesudah "Tbk",
   dan nama yang terpotong judul ("Otsu…"); nama kembar (awalan sama) digabung.
6. Tautan yang sudah dibuka radar sponsor dicatat di `radar_dicek` (migrasi 063) dan tidak dibuka lagi
   selama 60 hari, sehingga setiap putaran menjangkau tulisan baru.

## Sumber yang dinilai dan ditolak (2026-12-01)

| Sumber | Alasan |
| --- | --- |
| Instagram (akun info lomba, himpunan) | Wajib login; scraping melanggar ketentuan |
| Bing Web Search RSS | Mengabaikan operator kueri untuk klien otomatis; hasil tidak relevan |
| DuckDuckGo HTML | Koneksi ditolak |
| Google/Brave Search API | Butuh kunci API berbayar/akun; belum diminta |
| Untar, Esa Unggul, Raharja, Unpad | Firewall menolak klien server (403); tidak diakali |
| Situs company profile perusahaan | Tidak ada cara menemukan halaman kerja samanya tanpa mesin pencari |

## Akibat

- Lomba akademik lebih sedikit tetapi relevan; jumlahnya mengikuti isi infolomba.id.
- Hasil uji radar sponsor 2026-12-01: 70 halaman dibuka, 25 bukti, 23 perusahaan (Jakarta, Tangerang,
  Karawang, Bandung), hampir semuanya company visit; bukti sponsor murni masih jarang.
- Migrasi 063 harus diterapkan ke produksi sebelum kode ini berjalan di sana.
