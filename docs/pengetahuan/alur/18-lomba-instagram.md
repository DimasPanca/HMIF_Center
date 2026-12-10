# Lomba dari Instagram

## Siapa yang boleh
- Pengurus Departemen Internal, RnD, dan Minat dan Bakat melihat panel **Sumber Instagram**, menekan **Ambil sekarang**, dan mengatur akun sumber.
- Persetujuan lomba hasil impor sama dengan temuan otomatis lain: pengelola lomba menandai terverifikasi atau menolak.

## Letak menu
**Ruang Internal** atau **Ruang Minat dan Bakat** → tab Lomba → kotak **Sumber Instagram** di bawah tombol-tombol lomba.

## Langkah
1. Sistem mengambil postingan baru dari akun sumber setiap hari secara otomatis, lalu AI membaca caption (dan poster bila caption kurang jelas).
2. Untuk mengambil sekarang, klik **Ambil sekarang**. Status diperbarui sendiri; daftar lomba dimuat ulang saat selesai.
3. Lomba baru muncul berlabel **Otomatis · instagram @akun**. Buka tautannya, cek, lalu tandai terverifikasi atau tolak.
4. Klik **Rincian** untuk melihat antrean, pemakaian AI hari ini, kuota Meta, masa berlaku token, dan akun sumber.
5. Tambah akun: ketik username di **Tambah akun Instagram**, klik **Tambah**. Hentikan sementara: **Nonaktifkan**.
6. Postingan yang gagal dibaca 3 kali muncul di **Postingan gagal dibaca**; klik **Coba lagi**.

## Status dan siapa yang menindaklanjuti
- Postingan yang mengumumkan perpanjangan tenggat memperbarui lomba yang sudah ada (tidak membuat lomba baru). Lomba yang sudah terverifikasi diberi tanda perlu dicek ulang.
- Repost dari akun lain tidak membuat lomba ganda.
- Postingan lebih dari 45 hari tidak dibaca lagi. Lomba yang tenggatnya sudah lewat tidak dimasukkan.

## Kesalahan umum
- "Belum disiapkan Admin" → token Instagram Graph API belum dipasang di server.
- "Token Instagram ditolak Meta" atau "berakhir dalam N hari" → Admin membuat token baru (lihat ENV_SETUP).
- "Pengambilan ditahan sampai …" → batas pemakaian Meta tercapai; sistem melanjutkan sendiri setelahnya.
- Akun sumber bergalat → akun itu bukan akun Business/Creator, atau username salah.
- "Poster tidak bisa dibuka" di daftar gagal → info lomba hanya ada di poster dan tautan gambarnya sudah kedaluwarsa. Buka postingannya, lalu pakai **Dari poster / link**.
- Tombol hanya bisa ditekan 3 kali per jam.

## Tips
- Data lomba dibaca AI. Selalu buka tautan pendaftaran sebelum menyebarkan.
- Gambar dan caption tidak disimpan; yang tersimpan hanya ringkasan fakta lomba dan tautan ke postingan asli.
