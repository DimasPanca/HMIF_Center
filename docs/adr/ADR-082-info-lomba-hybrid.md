# ADR-082 — Info lomba hybrid: poster atau tautan dibaca AI

- **Status:** Diterima
- **Tanggal:** 2026-12-09
- **Terkait:** ADR-073 (radar lomba otomatis), ADR-063/080 (rantai penyedia AI Dhana)

## Konteks

Banyak info lomba hanya beredar sebagai poster di Instagram. ADR-073 sengaja tidak meng-*scrape*
Instagram secara otomatis: perlu login, melanggar ketentuan Instagram, dan akun pengambilnya bisa
diblokir. Pengurus Internal/RnD/Minat Bakat tetap harus mengetik ulang isi poster satu per satu.

Pemilik menyetujui jalan tengah (*hybrid*): radar otomatis ADR-073 tetap berjalan, ditambah tombol
untuk membaca SATU poster atau SATU tautan yang ditempel pengurus.

## Keputusan

1. Tombol **"Dari poster / link"** di daftar lomba (pengurus yang boleh menulis jenis lomba itu).
   Masukannya salah satu: berkas gambar poster (JPEG/PNG/WebP, maksimal 4 MB) atau tautan halaman
   publik (postingan Instagram, situs penyelenggara, dsb.).
2. `POST /api/lomba/ekstrak` (multipart). Tautan dibuka server lewat `periksaUrl` di setiap lompatan
   (host internal ditolak, pengalihan diperiksa ulang, maks. 1,5 MB HTML). Dari halaman diambil
   `og:title`, `og:description` (caption Instagram), `og:image`, dan sepotong teks halaman. Gambar
   `og:image` diunduh dengan aturan yang sama (hanya `image/*`, maks. 4 MB).
   Robot tetap memperkenalkan diri (`HMIF-Center-Radar/1.0`), tanpa login, tanpa menyamar, satu
   halaman per klik. Bila Instagram menolak (login wall), pengguna diminta mengunggah tangkapan layar.
3. Teks + gambar dikirim ke rantai penyedia AI Dhana. Rantai mendapat opsi `gambar`: Gemini lewat
   `inline_data`, penyedia OpenAI-compatible lewat `image_url` data URL dengan model visi
   (`<PENYEDIA>_MODEL_GAMBAR`, bawaan per penyedia). Penyedia tanpa model visi dilewati. Bila semua
   penyedia visi gagal tetapi ada caption, dicoba sekali lagi dengan teks saja.
4. AI membalas JSON; server merapikannya (`rapikanDraf`): kategori di luar daftar → `Nasional`,
   tenggat harus `YYYY-MM-DD` sah, tautan pendaftaran harus lolos `periksaUrl` (bila tidak, tautan
   yang ditempel dipakai).
5. **Tidak ada yang tersimpan** oleh route ini. Hasilnya membuka form "Tambah lomba" yang sudah
   terisi; pengurus memeriksa lalu menyimpan lewat `POST /api/lomba` biasa (validasi, hak akses,
   audit tetap jalur lama). Poster tidak disimpan di server.
6. Batas 20 kali per jam per akun. Data yang dikirim ke AI hanya poster/caption publik, bukan data
   pribadi; UI menegaskan "unggah poster lomba saja".

## Akibat

- Tidak ada migrasi dan tidak ada dependency baru.
- Akurasi bergantung pada penyedia AI; karena itu hasilnya selalu draf yang diperiksa manusia.
- Bila Instagram mengubah halaman publiknya, jalur tautan IG berhenti memberi data, dan pengguna
  diarahkan ke unggah poster (tidak merusak apa pun).
- Mode uji: `DHANA_PENYEDIA=palsu` mengembalikan draf tetap untuk e2e.
