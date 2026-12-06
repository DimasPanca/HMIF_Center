# ADR-078 — Pindah dari Supabase ke Neon (database, storage, login)

|                     |                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                                 |
| **Tanggal**         | 2026-12-06                                                                               |
| **Diputuskan oleh** | Pemilik produk (pesan 2026-12-05: pindah ke opsi murah; "koneksiin dan pindahin")        |
| **Mengganti**       | Supabase sebagai penyedia DB/Storage/Auth (SYSTEM_DESIGN §2, §12, §14); ADR-011 tetap    |

## Konteks

Supabase gratis akan dijeda saat tidak aktif dan paket berbayarnya di luar anggaran himpunan. Pemilik
meminta pindah ke layanan yang murah dan tetap hidup, selagi data aktual masih sedikit (±1.000 baris,
60 berkas). Pemilik sempat menyebut Neon + Cloudflare R2 + Auth.js/Better Auth; Neon akhirnya dipilih
untuk database **dan** penyimpanan berkas (Neon Object Storage, S3-compatible) supaya cukup satu akun.

## Keputusan

1. **Database: Neon Postgres** (proyek di Singapura, dekat Vercel `sin1`). Produksi = database `neondb`;
   uji = database `hmif_uji` di endpoint yang sama. Skema tetap dari `supabase/migrations/*` (tidak
   ditulis ulang). Fungsi khas Supabase yang dirujuk migrasi (`auth.uid()`, `auth.role()`, peran `anon`/
   `authenticated`/`service_role`, schema `extensions`) disediakan **shim** `supabase/neon/000_shim_neon.sql`
   (`scripts/neon-shim.ts`), dipasang sekali per database sebelum migrasi. RLS dua lapis (INV-01/02) tetap.
2. **Koneksi aplikasi lewat driver adapter** `@prisma/adapter-neon` (WebSocket, port 443) bila
   `DATABASE_URL` menunjuk `*.neon.tech`. Engine TCP bawaan Prisma tidak punya fallback IPv4; di jaringan
   yang sebagian alamat IPv6 Neon-nya tak terjangkau, koneksi macet sampai pool timeout. Driver berbasis
   Node memakai happy-eyeballs dan merupakan jalur yang Neon rekomendasikan untuk serverless. Middleware
   (edge) memakai driver HTTP Neon (`lib/db/edge.ts`). Skrip tetap postgres.js.
3. **Storage: Neon Object Storage** lewat `lib/storage/s3-adapter.ts` (`STORAGE_DRIVER` kosong = `s3`).
   Bucket `hmif-private` dan `hmif-public`; uji memakai `hmif-uji-private`/`hmif-uji-public` (ditegakkan
   `scripts/env-uji.ts`). Berkas privat hanya lewat signed URL ≤ 1 jam (ADR-011 tetap); berkas publik
   (`avatar/`, `aset/`) disajikan rute aplikasi `/api/berkas-publik/[...key]`, yang menolak prefix lain.
4. **Login mandiri, bukan Supabase Auth dan bukan Better Auth/Auth.js.**
   - `kredensial` (migrasi 065): hash scrypt (`node:crypto`). Hash bcrypt salinan Supabase tetap berlaku
     (`bcryptjs`) lalu diganti scrypt saat login berhasil — **password lama pengguna tidak berubah**.
   - `sesi_login`: hanya SHA-256 token yang disimpan; cookie `hmif_sesi` httpOnly, SameSite=Lax, Secure
     di produksi, 7 hari, diperpanjang middleware bila pengguna aktif; dibersihkan cron harian.
   - Alasan tidak memakai Better Auth/Auth.js: keduanya membawa tabel pengguna/sesi sendiri yang harus
     disinkronkan dengan `app_user`; undangan dan aktivasi akun harus tetap satu transaksi (kini cukup
     satu `INSERT kredensial` di dalam transaksi aktivasi); dan hash bcrypt lama bisa dipakai langsung.
     Aturan login (pembatas percobaan, pesan generik, akun nonaktif, audit LOGIN/LOGIN_GAGAL) tidak berubah.
5. **Realtime → sidik versi berkala.** Supabase Realtime tidak ada di Neon. Klien menanyakan
   `/api/realtime/versi?kanal=` setiap 1,5 detik selama pengguna aktif di tab itu (interaksi dalam 60 detik
   terakhir) dan 15 detik saat diam; berhenti saat tab tersembunyi/offline. Server membalas md5 isi kanal
   (`proker:`, `gantt:`, `kendala-kritis:`), dan klien memuat ulang hanya bila berubah. Jeda aktif dipilih
   agar kontrak realtime "< 3 detik" (T-079 #5, T-082 #4) tetap terpenuhi.
6. **Data dipindah apa adanya** oleh `scripts/neon-salin-data.ts` (semua tabel public + hash password
   dari `auth.users`) dan `scripts/neon-salin-storage.ts` (key berkas sama persis). Keduanya aman diulang
   dan dijalankan ulang sesaat sebelum Vercel dialihkan.

## Ditolak

- **Cloudflare R2 untuk berkas:** butuh akun kedua dan kartu; Neon Object Storage cukup untuk 129 MB.
- **Better Auth / Auth.js:** lihat butir 4.
- **Tetap di Supabase berbayar:** di luar anggaran.
- **Melonggarkan verifikasi TLS supaya engine Prisma bisa memakai IP v4 langsung:** tidak aman; adapter
  Neon menyelesaikan masalah yang sama tanpa melemahkan apa pun.

## Akibat

- Env produksi baru: `DATABASE_URL` (Neon pooled), `DIRECT_URL` (Neon direct), `AWS_ENDPOINT_URL_S3`,
  `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`. Variabel `NEXT_PUBLIC_SUPABASE_*` dan
  `SUPABASE_SECRET_KEY` tidak dipakai lagi (adapter `supabase` tetap ada sebagai pilihan eksplisit).
- Aplikasi butuh Node 22 (WebSocket bawaan untuk driver Neon) — sudah menjadi syarat proyek.
- Pemberitahuan perubahan antar-pengguna tiba ≤ ±2 detik saat aktif, hingga 15 detik pada tab yang
  didiamkan (langsung disusulkan begitu pengguna berinteraksi lagi). Setiap tab aktif mengirim ±40
  permintaan ringan per menit; pantau kuota fungsi Vercel bila jumlah pengguna bertambah.
- Dependency baru: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@neondatabase/serverless`,
  `@prisma/adapter-neon`, `bcryptjs`. `@supabase/*` masih terpasang untuk skrip penyalin dan adapter lama;
  boleh dilepas setelah pindah selesai dan stabil.
- Skrip uji (`seed:*`, `db:test`, `test:e2e`) menolak `neondb` di endpoint produksi (`scripts/jaga-produksi.ts`).
