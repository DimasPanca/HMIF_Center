# Rapat Daring HMIF Center — rancangan

Tanggal: 2026-12-10 · Status: menunggu persetujuan pemilik · ADR yang akan ditulis: ADR-084

## 1. Maksud dan alasan

HMIF ingin tempat rapat video sendiri di dalam HMIF Center (ala Google Meet), Rp0, dan setelah rapat
notulensinya terisi otomatis sebagai draf di fitur Notulensi yang sudah ada — supaya notulis tidak menyalin
ulang dari ingatan atau rekaman, dan kehadiran rapat daring tercatat tanpa absen manual.

Pola pakai (kata pemilik): rapat daring **jarang**; biasanya **10–30 orang**; rapat **~100 orang hampir
setahun sekali**.

## 2. Tujuan, bukan-tujuan, anti-tujuan

**Tujuan (tahap 1)**
- Ruang rapat video: kamera/mikrofon nyala-mati, daftar peserta, sampai 100 peserta.
- Bagi layar (presentasi).
- Chat teks selama rapat (tautan otomatis bisa diklik).
- Angkat tangan dengan urutan antrean, reaksi emoji, host bisa membisukan peserta.
- Voting cepat oleh host; hasilnya ikut ke notulensi.
- Pengurus login membuat rapat; tamu tanpa akun ikut lewat tautan dan menunggu di ruang tunggu sampai host
  mengizinkan.
- Notulensi otomatis: host menyalakan "Mulai catat", semua peserta melihat tanda "Sedang dicatat"; setelah
  rapat Dhana merangkum menjadi draf notulensi yang diperiksa dulu sebelum disimpan.

**Bukan tujuan (tahap 1)**
- Merekam video/suara rapat ke berkas.
- Breakout room, latar virtual, papan tulis bersama, terjemahan langsung/subtitle.
- Aplikasi ponsel khusus (cukup peramban ponsel).
- Enkripsi ujung-ke-ujung (media lewat server Cloudflare, terenkripsi transport seperti Meet biasa).

**Anti-tujuan (gagal walau "jalan")**
- Rapat menghabiskan kuota gratis Vercel sehingga **seluruh HMIF Center** dihentikan.
- Transkrip dikirim ke AI tanpa semua peserta tahu.
- Tamu bisa melihat atau memanggil apa pun di HMIF Center di luar rapat yang ia diundang.
- Notulensi tersimpan otomatis tanpa diperiksa manusia.

## 3. Batasan

- Hosting tetap Vercel Hobby + Neon (paket gratis). Tidak ada server baru, tidak ada biaya.
- Vercel Hobby: 1 juta panggilan fungsi/bulan untuk seluruh aplikasi; bila terlampaui akun bisa dijeda.
- Media lewat **Cloudflare Realtime SFU** (gratis 1.000 GB egress/bulan, SFU + TURN berbagi kuota; tanpa batas
  peserta tetap — batas praktisnya bandwidth). Pemilik membuat akun Cloudflare sendiri.
- Aturan data pribadi tetap: data pribadi (aspirasi, data mahasiswa, kontak, dll.) tidak dikirim ke AI.
  Transkrip rapat dikirim ke AI **hanya** bila host menyalakan pencatatan dan semua peserta diberi tahu.
- Pengenalan suara gratis di peramban (Web Speech API) hanya ada di Chrome/Edge, dan Chrome mengirim audionya
  ke layanan pengenalan suara Google — diberitahukan di layar persetujuan pencatatan.

## 4. Pendekatan yang dipertimbangkan

| | Cara | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | Cloudflare Realtime untuk media; sinyal (peserta, chat, tangan, reaksi, voting) lewat Neon dengan cek berkala | Rp0, tanpa layanan baru, pola ADR-078 sudah ada | Chat/reaksi terlambat ±2,5–5 detik; memakai kuota panggilan Vercel |
| B | Sama, sinyal lewat Cloudflare Worker + Durable Objects (WebSocket) | Langsung, kuota Vercel aman | Satu layanan lagi untuk di-deploy & dirawat, satu rahasia lagi |
| C | Tempel Jitsi Meet | Fitur lengkap instan | Tempel gratis dibatasi 5 menit; JaaS gratis 25 pengguna/bulan; notulensi tak bisa |

Pemilik memilih **A** karena rapat daring jarang dan biasanya 10–30 orang. Hitungan: rapat 20 orang × 1,5 jam
pada jeda 2,5 detik ≈ 43 ribu panggilan (±4% kuota bulanan); rapat 100 orang × 2 jam pada jeda 5 detik ≈ 144
ribu (±14%, setahun sekali). Lapisan sinyal dibuat di balik satu antarmuka supaya bisa diganti ke B kelak tanpa
merombak UI.

## 5. Rancangan

### 5.1 Halaman dan alur

- **`/rapat`** (sidebar, semua pengurus): daftar rapat aktif & terakhir milik periode; tombol **Buat rapat**
  (judul, opsional departemen). Hasil: kode rapat pendek acak (mis. `hmf-k3x9-p2`) dan tautan undangan.
- **`/rapat/[kode]`** ruang rapat untuk pengurus login → layar pratinjau (cek kamera/mic, nyala/mati) →
  masuk langsung.
- **`/rapat/gabung/[kode]`** (publik) untuk tamu: isi nama → pratinjau → **ruang tunggu** sampai host
  mengizinkan/menolak. Tamu mendapat token acak (cookie khusus rapat itu, disimpan ter-hash di DB, berlaku
  sampai rapat berakhir) — tidak memberi akses ke rute HMIF Center lain.
- Pembuat rapat = **host**; host bisa menjadikan pengurus lain **co-host**.
- Host: izinkan/tolak tamu, bisukan peserta, keluarkan peserta, mulai/hentikan catat, buat/tutup voting,
  **Akhiri rapat** (semua keluar).
- Rapat berakhir otomatis setelah 4 jam, atau 10 menit setelah peserta terakhir keluar.

Tata letak ruang (sketsa):

```
┌ Rapat Koordinasi BPH ─ ● Sedang dicatat ─────────── 00:42:10 ┐
│ ┌──────┐┌──────┐┌──────┐┌──────┐   │ Peserta (14) │ Chat │   │
│ │ Dimas││ Rani ││ ✋ 1 ││ Budi │   │ ✋ Bayu (1)               │
│ └──────┘└──────┘└──────┘└──────┘   │ ✋ Sari (2)               │
│ ┌──────┐┌──────┐┌──────┐┌──────┐   │ Dimas (host) 🎤           │
│ │ ...  ││      ││      ││      │   │ Ruang tunggu: Pak Andi [Izinkan] │
│ └──────┘└──────┘└──────┘└──────┘   │                           │
│            ‹ 1/2 ›                  │                           │
├──────────────────────────────────────────────────────────────┤
│  🎤  📷  🖥 Bagi layar  ✋  😀  📊 Voting  ⏺ Catat   [Akhiri]   │
└──────────────────────────────────────────────────────────────┘
```

### 5.2 Media (Cloudflare Realtime SFU)

- Peramban tidak pernah memegang token Cloudflare. Server memproksi panggilan SFU:
  `POST /api/rapat/[kode]/sfu/sesi`, `/sfu/trek` (publikasi & tarik), `/sfu/renegosiasi`, `/sfu/tutup`.
  Server memastikan pemanggil peserta sah rapat itu dan hanya menarik trek peserta rapat yang sama.
- TURN Cloudflare (kredensial berumur pendek dari server) untuk jaringan kampus yang ketat.
- Video dikirim **simulcast** 2 lapis (tinggi & rendah). Grid menampilkan **maksimal 16 video per halaman**
  memakai lapis rendah; layar yang dibagikan dan peserta yang disorot memakai lapis tinggi. Video di luar
  halaman tidak ditarik.
- Suara: tarik semua trek suara peserta yang mic-nya menyala.
- Env: `CF_REALTIME_APP_ID`, `CF_REALTIME_APP_TOKEN`, `CF_TURN_KEY_ID`, `CF_TURN_KEY_TOKEN`. Bila belum diisi,
  halaman Rapat menampilkan "Rapat daring belum disiapkan Admin" dan tidak ada yang rusak.

### 5.3 Sinyal (Cara A)

- Tabel baru (migrasi 068): `rapat`, `rapat_peserta` (peran, status LOBI/MASUK/KELUAR/DITOLAK, sesi & trek SFU,
  mic/kamera, `tangan_pada`, `terakhir_aktif`, token tamu ter-hash), `rapat_pesan` (chat & reaksi),
  `rapat_voting`, `rapat_suara`, `rapat_transkrip`, `rapat_hasil`.
- Satu titik cek: `GET /api/rapat/[kode]/keadaan?kursor=…` mengembalikan **perubahan sejak kursor** (peserta
  berubah, pesan/reaksi baru, voting) dan sekaligus mencatat `terakhir_aktif`. Aksi tulis (kirim chat, angkat
  tangan, mic, reaksi, suara voting) memakai `POST` yang **langsung mengembalikan perubahan terbaru** sehingga
  tidak perlu cek tambahan.
- Jeda cek: **2,5 detik** bila ≤30 peserta, **5 detik** bila >30, **8 detik** bila tab tersembunyi.
- Peserta dianggap keluar bila 25 detik tanpa cek.
- Antarmuka klien `SaluranRapat` (ambil keadaan, kirim aksi) — implementasi kini polling; bisa diganti WebSocket.

**Pengaman kuota**: saat rapat berakhir, server mencatat perkiraan panggilan (detik-peserta ÷ jeda). Bila
perkiraan bulan berjalan melewati **300 ribu**, rapat baru memakai jeda dua kali lipat dan host melihat
peringatan; di atas **500 ribu**, membuat rapat baru ditolak sampai bulan berganti (Admin bisa melihat angkanya).

### 5.4 Notulensi otomatis

1. Host menekan **Mulai catat** → semua peserta melihat banner "Sedang dicatat" (tamu juga diberi tahu saat
   masuk bila pencatatan sedang aktif).
2. Peramban tiap peserta (Chrome/Edge) mengubah **suaranya sendiri** menjadi teks (Web Speech API, `id-ID`)
   selama mic menyala, lalu mengirim potongan final tiap ±10 detik ke `/api/rapat/[kode]/transkrip`. Jadi
   transkrip sudah lengkap dengan nama pembicara. Peserta yang perambannya tidak mendukung ditandai ke host
   ("ucapan X tidak tercatat").
3. Host menekan **Hentikan catat** atau **Akhiri rapat** → server menyusun transkrip urut waktu, mengirim ke
   rantai AI Dhana (dipotong per bagian bila panjang) dan meminta JSON: ringkasan, keputusan, action item
   (tugas, nama PIC, tenggat bila disebut).
4. Halaman hasil rapat (`/rapat/[kode]/hasil`) menampilkan ringkasan, transkrip, chat, hasil voting, dan
   kehadiran. Tombol **Jadikan notulensi** membuka form notulensi yang **sudah terisi** (judul, tanggal, jam
   mulai/selesai, tempat "Rapat daring HMIF Center", kehadiran = pengurus yang masuk → HADIR, keputusan,
   action item dengan PIC dicocokkan ke nama pengurus, konten = ringkasan + hasil voting + daftar tamu).
   Penyimpanan memakai `buatNotulensi` dan izin yang sudah ada (hanya yang boleh menulis notulensi).
5. Transkrip mentah dan chat dihapus otomatis **30 hari** setelah rapat berakhir (cron yang ada); ringkasan
   dan kehadiran disimpan bersama rapat.

### 5.5 Batas laju dan keamanan

- Chat 30/menit per peserta, reaksi 20/menit, tamu bergabung 10/jam per IP (hash), buat rapat 10/jam.
- Panjang chat ≤1.000 karakter, nama tamu ≤60 karakter, disanitasi.
- Hanya host/co-host yang bisa aksi host; diperiksa di server, bukan hanya disembunyikan di UI.
- "Bisukan" oleh host: klien peserta mematikan trek mic-nya; peserta bisa menyalakan lagi (seperti Meet).
- Kapasitas aplikasi: 100 peserta per rapat (ditolak ramah bila penuh).

## 6. Pengujian

- Unit: penyusun perubahan keadaan, antrean tangan, penghitungan voting, penentuan jeda & pengaman kuota,
  penyusun prompt dan perapi jawaban ringkasan AI, prefill notulensi.
- DB (`hmif_uji`): alur peserta (lobi → izin → masuk → keluar), token tamu, hak host, pembersihan 30 hari.
- E2E Playwright dengan SFU tiruan (`RAPAT_SFU=palsu`, bukan produksi) dan dua konteks peramban: buat rapat,
  tamu menunggu & diizinkan, chat, angkat tangan, voting, catat → hasil → **Jadikan notulensi** terisi.
- Media nyata diuji manual bersama pemilik setelah kunci Cloudflare terpasang.

## 7. Keputusan kecil (usulan perancang, bisa dikoreksi pemilik)

- Yang boleh membuat rapat & masuk tanpa ruang tunggu: pengguna login yang punya peran di **periode aktif**.
  Pengguna login tanpa peran periode aktif diperlakukan seperti tamu (menunggu izin).
- Tamu boleh chat, reaksi, angkat tangan, dan ikut voting; tidak bisa membuat voting atau aksi host.
- Voting: satu pilihan per orang, hasil berupa jumlah (tidak menampilkan siapa memilih apa); 2–6 opsi.
- Departemen pada rapat (opsional) dipakai sebagai departemen notulensi saat **Jadikan notulensi**.
- Halaman hasil bisa dibuka host, co-host, pengurus yang hadir, dan yang boleh menulis notulensi.
- Tidak ada dependency npm baru: WebRTC bawaan peramban, Cloudflare dipanggil dengan `fetch`.
- Item sidebar baru **Rapat** di grup umum, untuk semua pengurus.

## 8. Yang diserahkan ke pembangun

Struktur file/komponen, nama tabel/kolom persisnya, bentuk payload API, pembagian halaman grid, gaya visual
mengikuti skill `hmif-design-linear`, pesan galat, dan penanganan detail renegosiasi WebRTC — selama mengikuti
keputusan di atas.

## 9. Yang harus dilakukan pemilik

1. Buat akun Cloudflare gratis → aktifkan **Realtime** (SFU) dan buat **TURN key**.
2. Isi empat env Cloudflare di Vercel (Production) → Redeploy.
3. Ikut uji coba media nyata (2–3 perangkat).
