# ADR-081 — Admin mereset password pengguna; pengguna wajib menggantinya

|                     |                                                                                         |
| ------------------- | --------------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                                |
| **Tanggal**         | 2026-12-09                                                                              |
| **Diputuskan oleh** | Pemilik produk (pesan 2026-12-09: "coba setting admin harus bisa ganti password usernya"; "Ya, buatkan") |
| **Menambah**        | ADR-078 (login mandiri), ADR-079 (ganti password sendiri)                               |

## Konteks

Pengurus yang lupa password tidak punya jalan keluar. "Ganti password" di Profil butuh password lama.
Admin hanya bisa mengubah nama, angkatan, nomor HP, status aktif, dan peran. Satu-satunya jalan adalah
skrip `scripts/reset-sandi.ts`, dan skrip itu hanya bisa dijalankan pengembang.

## Keputusan

1. **Admin → Pengguna → Reset password.**
   - Admin mengetik password sementara dua kali, atau menekan **Buat acak**.
   - Aturannya sama dengan password biasa (`kataSandi`): minimal 8 karakter, ada huruf dan angka,
     maksimal 128 karakter.
   - Hanya pemegang `user.update` yang bisa memakainya, yaitu Admin.
   - Admin tidak bisa mereset akunnya sendiri lewat fitur ini. Untuk itu, Admin memakai Profil.
2. **Efek reset:**
   - Hash baru disimpan di `kredensial`, dengan `wajib_ganti = true` (migrasi 067).
   - Semua sesi pengguna itu diakhiri.
   - Satu baris `audit_log` dicatat: aksi `RESET_PASSWORD`, entitas `kredensial`, pelaku Admin. Isinya
     tanpa password dan tanpa hash.
3. **Wajib ganti.**
   - Selama `wajib_ganti` bernilai true, layout dasbor mengarahkan pengguna ke `/ganti-password`.
   - Di halaman itu pengguna memakai password sementara sebagai password lama, lalu membuat password
     baru.
   - `setelSandi` (ganti password sendiri) mengembalikan `wajib_ganti` ke false.
   - Dengan begitu Admin tidak mengetahui password akhir pengguna.
4. **Skrip darurat** `scripts/reset-sandi.ts` tetap ada untuk keadaan tanpa Admin yang bisa login.
   - Password diketik pemiliknya sendiri di terminal.
   - Skrip ini tidak menyalakan `wajib_ganti`.

## Batas

Paksaan ganti password berlaku di antarmuka (layout dasbor), bukan di setiap route API. Pengguna yang
memanggil API langsung dengan sesi barunya masih bisa bekerja sampai ia mengganti password. Ini
diterima karena sesinya sah dan haknya tidak bertambah.
