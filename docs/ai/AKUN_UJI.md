# Akun uji (hanya DB Testing)

Semua akun di bawah **hanya ada di proyek Supabase Testing** (dibuat lewat `npm run uji -- …`). Akun-akun
ini tidak ada di database produksi, dan skrip penjaga (`scripts/jaga-produksi.ts`) menolak membuatnya di sana.

**Kata sandi semua akun:** konstanta `PASSWORD_UJI` di `e2e/fixtures/akun.ts`.

## Akun per Ruang Departemen

Anggota bisa menulis di ruangnya. Kadept bisa menulis dan menghapus milik anggota lain bila fiturnya
membolehkan.

| Departemen | Kadept | Anggota |
|---|---|---|
| Internal | `e2e-int-kadept@uji.test` | `e2e-int-anggota@uji.test` |
| Eksternal | `e2e-eks-kadept@uji.test` | `e2e-eks-anggota@uji.test` |
| Kaderisasi | `e2e-kad-kadept@uji.test` | `e2e-kad-anggota@uji.test` |
| Minat dan Bakat | `e2e-mikat-kadept@uji.test` | `e2e-mikat-anggota@uji.test` |
| Kominfo | `e2e-kom-kadept@uji.test` | `e2e-kom-anggota@uji.test` |
| Riset and Development | `e2e-rnd-kadept@uji.test` | `e2e-rnd-anggota@uji.test` |

Catatan akses khusus:

- Aspirasi Internal hanya terbaca Kadept Internal (`e2e-int-kadept`) dan Ketua.
- Halaman `/aset` terbuka untuk semua pengurus; hanya akun Kominfo yang bisa mengunggah atau menghapus.

## Akun pimpinan dan peran lain (dari `npm run uji -- npm run seed:e2e-auth`)

| Peran | Email | Catatan |
|---|---|---|
| Ketua | `e2e-aktif@uji.test` | Membaca semua Ruang Departemen dan aspirasi |
| Wakil | `e2e-wakil@uji.test` | Membaca semua Ruang Departemen, kecuali aspirasi |
| Sekum | `e2e-sekum@uji.test` | |
| Bendum | `e2e-bendum@uji.test` | |
| BPH | `e2e-bph@uji.test` | |
| Admin | `e2e-admin@uji.test` | Tidak bisa membaca Ruang Departemen |
| Kadept (umum) | `e2e-kadept@uji.test` | |
| Anggota (umum) | `e2e-anggota@uji.test` | |
| Multi peran | `e2e-multi@uji.test` | |
| Nonaktif | `e2e-nonaktif@uji.test` | Untuk menguji penolakan login |

## Membuat ulang

1. `npm run uji -- npm run seed:e2e-auth`: membuat akun pimpinan dan peran lain.
2. `npm run uji -- npm run seed:akun-departemen`: membuat atau menyetel ulang akun keenam departemen.
