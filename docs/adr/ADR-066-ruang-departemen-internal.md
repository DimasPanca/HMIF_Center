# ADR-066 — Ruang Departemen dan fitur Departemen Internal

|                     |                                                              |
| ------------------- | ------------------------------------------------------------ |
| **Status**          | Diterima                                                     |
| **Tanggal**         | 2026-11-16                                                   |
| **Diputuskan oleh** | Pemilik produk (`docs/ai/FITUR_DEPARTEMEN.md`, 2026-11-15)   |
| **Melengkapi**      | ADR-037 (menu per peran), ADR-038 (formulir), ADR-065        |

## Konteks

Pemilik meminta fitur khusus per departemen. Departemen Internal dikerjakan lebih dulu: Data Aspirasi,
Evaluasi Rapat, Informasi Lomba (ekspor Excel per bulan), dan daftar wisudawan untuk penjemputan.
PRD dan matriks izin (beku) tidak mengenal fitur-fitur ini.

## Keputusan

1. **Ruang Departemen** (`/ruang/<departemen>`): menu baru untuk pengurus departemen (Kadept/Anggota)
   dan untuk Ketua serta Wakil. Hak rinci di `lib/departemen/akses.ts` (aplikasi) dan predikat SQL
   `anggota_dept()`, `baca_ruang_dept()` (migrasi 055). Matriks izin `can()` tidak diubah.
2. **Aspirasi hanya terbaca Kadept Internal dan Ketua.** Admin, BPH, Wakil, dan Sekum tidak, sesuai
   permintaan pemilik untuk melindungi pengirim. Lapisannya:
   - Form publik `/aspirasi` tanpa akun. Tidak ada kolom pengirim, IP, atau user agent; kontak opsional.
   - Isi, kontak, dan catatan tindak lanjut **disandikan di aplikasi** (AES-256-GCM, kunci
     `ASPIRASI_KUNCI`). Database, backup, dan dashboard Supabase hanya melihat sandi. CHECK di tabel
     menolak teks polos.
   - RLS `baca_aspirasi()` dan pemeriksaan aplikasi; klien tidak bisa menyisipkan langsung.
   - **Pengecualian INV-07:** tabel `aspirasi` tidak memakai trigger `fn_audit`, karena audit log
     dibaca Admin dan barisnya akan memuat isi. Perubahan status dicatat aplikasi ke audit_log
     **tanpa isi** (siapa, kapan, status lama/baru).
   - Halaman aspirasi menampilkan nama semua orang yang saat ini bisa membaca, supaya pemberian peran
     yang membuka akses (mis. Admin memberi dirinya peran Kadept Internal) langsung terlihat.
   - Aspirasi tidak pernah dikirim ke penyedia AI mana pun.
   - Batas: pemegang kunci dan kredensial database sekaligus (pengelola server) secara teknis tetap
     dapat membukanya. Ini tidak bisa dihilangkan tanpa penyandian di peramban penerima.
3. **Tabel lomba dipakai bersama**: `jenis` AKADEMIK (Internal, RnD) dan NON_AKADEMIK (Minat dan
   Bakat). Semua pengurus membaca. Tombol "Cek sumber" memakai `lib/radar/validator.ts`; status
   TERVERIFIKASI hanya diberikan pengurus.
4. **Wisudawan lewat tempel tabel**, bukan pengambilan otomatis: situs wisuda dijaga Cloudflare.
5. `PRISMA_TX_TIMEOUT_MS` (opsional) menaikkan batas transaksi Prisma; hanya diisi di `.env.test`
   karena DB uji berada di Sydney.

## Konsekuensi

- **Wajib sebelum dipakai di produksi:** isi `ASPIRASI_KUNCI` (32 byte acak, base64) di Vercel dan
  simpan salinannya di tempat aman. Kunci yang hilang berarti aspirasi lama tidak terbaca. Tanpa kunci,
  form aspirasi menolak kiriman (tidak pernah menyimpan teks polos).
- Migrasi 055 belum diterapkan ke produksi; butuh izin pemilik (`db:migrate`).
- Pencocokan wisudawan dengan data mahasiswa menyusul bersama tabel mahasiswa (Kaderisasi).
