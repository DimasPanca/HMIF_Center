# ADR-077 — Pendataan prestasi dan sertifikat bakat

|                     |                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                            |
| **Tanggal**         | 2026-12-01                                                                          |
| **Diputuskan oleh** | Pemilik produk (pesan 2026-12-01)                                                   |
| **Melengkapi**      | ADR-069 (pendataan bakat), ADR-066 (Ruang Internal), ADR-070 (Ruang Kominfo)        |

## Keputusan

1. **Dua form pendataan publik dalam satu tautan bersama.** `/bakat` (minat dan bakat) dan `/prestasi`
   (prestasi) saling terhubung lewat pilihan di atas form. Tanpa akun; dijaga validasi server, pembatas
   laju per hash IP (bakat 40/jam, prestasi 20/jam), dan perangkap bot.
2. **Sertifikat bakat** (opsional, JPG/PNG/PDF) dan **foto penyerahan penghargaan** (wajib, gambar) serta
   **sertifikat prestasi** (opsional) dikompres dua kali:
   - Browser (`lib/berkas/kompres-klien.ts`): gambar → JPEG, sisi ≤ 1600 px, ≤ 700 KB; PDF ≤ 1 MB.
   - Server (`lib/berkas/kompres.ts`, sharp): jenis dikenali dari isi berkas; gambar → JPEG, sisi ≤ 1600 px,
     kualitas diturunkan sampai ≤ 400 KB, EXIF dibuang; PDF ≤ 1 MB disimpan apa adanya (tanpa dependency
     baru PDF tidak bisa dikompres; batas ukuran yang menjaganya).
   Berkas disimpan di storage **privat** (`bakat/sertifikat/…`, `prestasi/foto/…`, `prestasi/sertifikat/…`)
   dan disajikan lewat rute berizin. Bila baris gagal disimpan (mis. isian ganda), berkas dihapus lagi.
3. **Isian form prestasi** sesuai daftar pemilik: nama, NIM, jurusan, tingkat (Internasional/Nasional/
   Universitas), nama prestasi, nama kegiatan, penyelenggara, peringkat, dosen pembimbing/pendamping, URL
   laman penyelenggara, foto penyerahan, tema, nomor telepon/WA. Tabel `prestasi` (migrasi 064).
4. **Kominfo → tab "Apresiasi Prestasi":** setiap isian menjadi tugas desain dengan status Belum
   dikerjakan → Dikerjakan → Sudah dikerjakan, foto, tautan sertifikat, laman penyelenggara, dan tombol
   WhatsApp. Hanya pengurus Kominfo yang mengubah status.
5. **Internal → tab "Mahasiswa Berprestasi":** "List data mahasiswa berprestasi HMIF FT Untirta" dari data
   yang sama, dengan cari/saring, sunting, hapus, **ekspor Excel** dan **impor Excel** (kolom sama seperti
   form; judul kolom dicocokkan longgar; baris tidak sah dilaporkan beserta alasannya). Hanya pengurus
   Internal yang menyunting, menghapus, dan mengimpor.
6. Kedua tabel memuat data pribadi: tanpa trigger `fn_audit`, aksi pengurus dicatat ke `audit_log` tanpa
   isi; tidak pernah dikirim ke AI. Pembaca: Kominfo, Internal, Ketua, Wakil (prestasi); Minat dan Bakat,
   Ketua, Wakil (bakat).

## Akibat

- Migrasi 064 harus diterapkan ke produksi sebelum fitur ini dipakai.
- Ruang Minat dan Bakat mendapat tombol salin tautan "Semua angkatan & pengurus" selain tautan per
  angkatan; Ruang Kominfo dan Internal menampilkan kartu tautan form prestasi.
