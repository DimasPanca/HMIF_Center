# ADR-079 — Akun pengurus nyata: login NIM, ganti password, kontak darurat, impor Excel

|                     |                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                                 |
| **Tanggal**         | 2026-12-09                                                                               |
| **Diputuskan oleh** | Pemilik produk (pesan 2026-12-09: "tambahkan data-data itu dan buatkan akun sesuai rolenya") |
| **Menambah**        | ADR-078 (login mandiri); matriks izin `lib/auth/permissions.ts`                          |

## Konteks

Data pengurus Kabinet Vardhana (89 orang + 5 menyusul) ada di satu berkas Excel: sheet jawaban Google
Form plus sheet per bagian (`Topman`, `Internal`, `Eksternal`, `Rnd`, `Mikat`, `Kaderisasi`, `Kominfo`)
yang lebih lengkap. Tiap orang butuh akun dengan peran sesuai jabatannya. Pemilik meminta hanya data
penting: nama, NIM, jabatan, nomor darurat. Akun lama memakai email `@hmif.test` yang tidak dikenal
pengurus; NIM-lah yang mereka hafal.

## Keputusan

1. **Login dengan NIM atau email.** Masukan berupa 6–20 digit dicari di `app_user.nim` (akun aktif
   diutamakan; dua akun setara → ditolak, pesan generik). Selain itu dicari per email. Pesan gagal
   tetap satu: "NIM/email atau password salah". Indeks `app_user_nim` ditambah (migrasi 066).
2. **Email akun baru = `<NIM>@hmif.test`** — pengenal internal saja (kolom wajib unik), tidak dipakai
   untuk mengirim apa pun.
3. **Ganti password sendiri** di Profil (`POST /api/auth/ganti-sandi`): wajib password lama, aturan
   sama dengan `kataSandi`, kena pembatas laju login, sesi lain dicabut, diaudit `GANTI_PASSWORD`.
4. **Kontak darurat = tabel terpisah `pengurus_kontak_darurat`** (migrasi 066), bukan kolom `pengurus`,
   karena `pengurus` dibaca semua pengurus. Nomor utama + nomor kedua opsional (sebagian mengisi ayah dan
   ibu) + "Nama - hubungan". Baca: ADMIN/KETUA/WAKIL/SEKUM semua; KADEPT departemennya; siapa pun miliknya
   sendiri; BENDUM/ANGGOTA/BPH lainnya tidak. Tulis: ADMIN/SEKUM. RLS + service (`lib/pengurus/kontak-darurat.ts`)
   menegakkan hal yang sama. Data pribadi → tanpa trigger `fn_audit`, tidak dikirim ke AI.
5. **Pemetaan jabatan → peran** (`lib/pengurus/impor-kabinet.ts`): Ketua Himpunan → KETUA; Wakil Ketua →
   WAKIL; Sekretaris Umum/1/2 → SEKUM; Bendahara Umum/1/2 → BENDUM; Ketua Departemen → KADEPT departemen
   sheet-nya; Anggota/Staff/Anggota RND/Divisi X → ANGGOTA departemen sheet-nya. Jabatan asli disimpan di
   `jabatan_teks`/`pengurus.jabatan`. **Jabatan tak dikenal menghentikan impor** — peran adalah hak akses,
   tidak boleh ditebak.
6. **Impor lewat skrip** `scripts/impor-pengurus.ts`: simulasi bawaan; `--terapkan` satu transaksi;
   produksi wajib `--produksi`; idempoten (orang yang menyusul cukup ditambah ke berkas lalu impor ulang).
   Akun dicocokkan per NIM lalu per nama persis. Password awal acak (8 huruf + 4 angka) hanya untuk akun
   tanpa password, ditulis ke berkas xlsx **di luar repo**; tidak pernah ke layar, log, atau audit.
   Alamat, tanggal lahir, Instagram, foto tidak dibaca.

## Akibat

- Pengurus masuk dengan NIM + password awal, lalu menggantinya sendiri.
- Akun demo generik (`kadept.*`, `anggota.*`, `bendahara@`, `sekretaris@`) dan baris pengurus fiktif
  tidak dihapus otomatis — keputusan pemilik.
- `scripts/db.ts` `db:reset` tidak lagi memberi grant ke peran `postgres` bila peran itu tidak ada (Neon).
