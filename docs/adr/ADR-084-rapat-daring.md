# ADR-084 — Rapat Daring dengan notulensi otomatis

- **Status:** Diterima
- **Tanggal:** 2026-12-10
- **Terkait:** ADR-078 (tanpa realtime, cek berkala), ADR-080 (rantai AI Dhana), modul Notulensi
- **Rancangan lengkap:** `docs/superpowers/specs/2026-12-10-rapat-daring-design.md`

## Konteks

Pemilik ingin ruang rapat video sendiri di HMIF Center (gaya Meet) dengan notulensi otomatis, tanpa
biaya. Rapat daring jarang; biasanya 10–30 orang, rapat 100 orang sekitar sekali setahun. Vercel tidak
bisa menjadi server media (tidak ada koneksi persisten), dan sejak ADR-078 aplikasi tidak memakai
realtime.

## Keputusan

1. **Media lewat Cloudflare Realtime SFU** (gratis 1.000 GB/bulan, SFU + TURN berbagi kuota). Peramban
   tidak pernah memegang token Cloudflare: server memproksi `sesi`, `trek`, `renegosiasi`, `tutup`
   (`lib/rapat/sfu.ts`). Video simulcast 2 lapis; grid 16 ubin per halaman, video di luar halaman tidak
   ditarik. Env: `CF_REALTIME_APP_ID`, `CF_REALTIME_APP_TOKEN`, `CF_TURN_KEY_ID`, `CF_TURN_KEY_TOKEN`.
   `RAPAT_SFU=palsu` hanya untuk uji (rapat tanpa media).
2. **Sinyal lewat Neon dengan cek berkala (Cara A).** Satu titik `GET /api/rapat/[kode]/keadaan?kursor=`
   mengembalikan perubahan sejak kursor; aksi lewat `POST /api/rapat/[kode]/aksi`. Jeda 2,5 detik (≤30
   peserta), 5 detik (>30), 8 detik bila tab tersembunyi. Cara B (Cloudflare Worker + WebSocket) ditolak
   pemilik karena rapat jarang; antarmuka klien `SaluranRapat` dibiarkan bisa diganti.
3. **Pengaman kuota Vercel:** perkiraan panggilan per rapat dicatat saat selesai. Di atas 300 ribu/bulan
   jeda digandakan dan host diberi peringatan; di atas 500 ribu, rapat baru ditolak sampai bulan berganti.
4. **Akses:** pengurus dengan peran di periode aktif membuat dan masuk rapat; tamu tanpa akun ikut lewat
   `/gabung/[kode]`, menunggu di ruang tunggu sampai diizinkan host/co-host, dan hanya bisa menyentuh
   rapat itu (cookie `hmif_rapat_tamu` berisi token acak; server menyimpan hash-nya). Batas: buat rapat
   10/jam, tamu bergabung 10/jam per IP (hash), chat 30/menit, reaksi 20/menit, 100 peserta.
5. **Notulensi otomatis:**
   - Pencatatan mati secara bawaan. Host menekan **Mulai catat**; semua peserta melihat banner dan
     layar persetujuan sebelum ucapannya dicatat (ditanya lagi tiap kali pencatatan dinyalakan ulang).
   - Peramban tiap peserta (Chrome/Edge, Web Speech API `id-ID`) mengubah ucapannya sendiri menjadi teks
     selama mic menyala, dikirim tiap 10 detik ke `/api/rapat/[kode]/transkrip`. Peramban tanpa dukungan
     dilaporkan ke host. Layar persetujuan menyebut bahwa Chrome mengirim suara ke layanan Google.
   - Saat host **mengakhiri** rapat yang pernah dicatat, server merangkum transkrip di latar (`after()`)
     dengan rantai AI Dhana: dibagi per ±20 ribu karakter, tiap bagian dirangkum, lalu digabung. Hasil:
     ringkasan, keputusan, action item (tugas, nama PIC, tenggat) di tabel `rapat_hasil`.
     `POST /api/rapat/[kode]/ringkas` membuat ulang (5/jam per pengguna).
   - Halaman `/rapat/[kode]/hasil` (host/co-host, pengurus yang hadir, atau yang boleh menulis notulensi)
     menampilkan ringkasan, kehadiran, tamu, voting, transkrip, chat. **Jadikan notulensi** membuka
     form notulensi yang terisi; tidak ada yang tersimpan sampai notulis menekan Simpan.
   - Transkrip dan chat dihapus cron harian 30 hari setelah rapat selesai; ringkasan dan kehadiran tetap.
6. Data pribadi tetap tidak dikirim ke AI; transkrip rapat hanya dikirim bila host menyalakan pencatatan
   dan semua peserta diberi tahu.

## Akibat

- Migrasi `068_rapat_daring.sql`: `rapat`, `rapat_peserta`, `rapat_pesan`, `rapat_voting`, `rapat_suara`,
  `rapat_transkrip`, `rapat_hasil`, dan kolom pemakaian kuota.
- Ringkasan hanya dibuat saat rapat diakhiri atau diminta; menghentikan pencatatan di tengah rapat tidak
  langsung merangkum (menghemat kuota AI; transkrip tetap tersimpan).
- Media nyata diuji `e2e/rapat-media.spec.ts` (Cloudflare sungguhan, kamera/mic palsu Chromium; jalan hanya bila
  `CF_REALTIME_APP_*` diisi). Dua pelajaran dari uji pertama pemilik (2026-12-10): `Permissions-Policy` harus
  `microphone=(self)`, dan sesi SFU dibuat saat pertama terbit/tarik, bukan saat masuk — sesi yang tidak segera
  tersambung ditolak Cloudflare (410 "Session appears to be disconnected"). Bagi layar dan HP sungguhan tetap diuji
  manual.
- Tanpa kunci Cloudflare, halaman Rapat menampilkan "belum disiapkan Admin"; fitur lain tidak terdampak.

## Pembaruan 2026-12-11 — kestabilan media dan alur rapat

Keluhan pemilik: "kadang suara tidak masuk". Penyebab yang ditemukan di kode dan perbaikannya:

1. **Audio ditarik ulang setiap mic dinyalakan.** Dulu audio peserta hanya ditarik saat mic-nya menyala, jadi setiap
   kali mic dinyalakan pendengar menunggu cek berkala lalu tarik ulang ke SFU (bisa gagal). Kini rapat ≤ 30 peserta
   menarik audio semua peserta yang sudah menerbitkan mic, termasuk yang bisu (trek bisu hanya mengirim senyap)
   (`AMBANG_AUDIO_SELALU` di `lib/rapat/aturan.ts`).
2. **Tarik yang gagal tidak pernah dicoba lagi** sampai daftar peserta berubah. Kini dicoba lagi tiap 3 detik.
3. **Tanpa pemulihan koneksi.** Koneksi `failed`, `disconnected` > 5 detik, atau tidak tersambung dalam 15 detik kini
   dibangun ulang otomatis (sesi SFU baru, terbit ulang trek lokal, tarik ulang trek remote) dengan jeda 0–15 detik,
   maksimal 6 kali lalu tombol "Sambungkan ulang"; peristiwa `online` mencoba segera (`lib/rapat/koneksi.ts`).
4. **Autoplay ditolak diam-diam.** Kini muncul tombol "Aktifkan suara" (dan klik apa pun di halaman membuka suara).
5. **Perangkat terputus** (headset dicabut, Bluetooth berganti) kini diambil ulang otomatis; mic yang dibisukan sistem
   dilaporkan. Perangkat (mic, kamera, speaker) bisa diganti di tengah rapat tanpa renegosiasi.
6. **Peserta tertandai KELUAR** setelah 25 detik tanpa cek (HP terkunci, tab dibekukan) kini masuk lagi otomatis tanpa
   membongkar media; menutup tab mengirim `keluar` (fetch keepalive). Dikeluarkan host (DITOLAK) tidak masuk lagi.

Alur dirapikan: lobi pra-gabung (pratinjau kamera, meter mic, pilihan perangkat, tes speaker; pilihan diingat di
peramban) → ruang tunggu (bisa dibatalkan) → ruang rapat (indikator kualitas koneksi, daftar status, cincin peserta
yang berbicara) → keluar (bisa masuk lagi) / rapat berakhir. Tanpa migrasi dan tanpa perubahan API.
