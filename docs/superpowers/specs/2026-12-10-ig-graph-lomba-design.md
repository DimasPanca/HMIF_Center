# Rancangan: Info lomba dari Instagram Graph API resmi

Tanggal: 2026-12-10 · Revisi 2 (11 poin koreksi pemilik) · Status: arah disetujui, revisi menunggu baca ulang ·
ADR yang akan ditulis: ADR-085

## 1. Maksud dan alasan

Pengurus Internal, RnD, dan Minat Bakat mengumpulkan info lomba dari akun Instagram seperti @infolomba dan
@csrelatedcompetitions. ADR-083 membaca caption lewat skrip Instaloader di laptop: laptop harus menyala dan Instaloader
bisa ditolak Instagram. Pemilik sudah menyiapkan jalur resmi: aplikasi Meta "ScrapersPro API", akun Instagram
Business @scraperspro (ID `17841413248416938`) terhubung ke Facebook Page `1528554640336812`, dan query Business
Discovery terhadap @infolomba berhasil di Graph API Explorer (v27.0, termasuk `media.limit(100)`).

Tujuannya: server HMIF Center membaca postingan terbaru akun-akun sumber lewat Graph API, AI mengubahnya menjadi data
lomba terstruktur, pengurus memeriksa lalu menyetujui di tab Lomba. Rp0, tanpa laptop, andal.

## 2. Tujuan, bukan-tujuan, anti-tujuan

**Tujuan**
- Banyak akun sumber, dikelola pengurus berwenang dari aplikasi (bukan env).
- Antrean postingan persisten: tiap postingan yang sudah diambil tidak hilang walau satu jalan terpotong; jalan
  berikutnya (cron atau tombol) melanjutkan.
- Caption dulu; AI visi membaca poster hanya bila data penting kurang atau keyakinan AI rendah.
- Kolom lomba baru (keputusan pemilik: kolom, bukan teks keterangan): buka pendaftaran, pelaksanaan, biaya, hadiah,
  format, lokasi, sasaran peserta, tema, tautan panduan, edisi.
- Deduplikasi bertingkat yang membedakan repost, pembaruan info, perpanjangan tenggat, edisi berbeda, dan lomba baru.
- Panel pemantauan: ambil terakhir yang berhasil, jadwal berikutnya, antrean, hasil, galat, pemakaian AI, pemakaian
  kuota Meta, masa berlaku token.

**Bukan tujuan**
- Scraping tidak resmi, otomasi peramban, melewati pembatasan Meta.
- Menyimpan atau menampilkan ulang gambar/video dan caption utuh pihak ketiga (lihat §8).
- Embedding/vektor untuk kemiripan (cukup kemiripan teks tanpa dependensi, §6.4).
- App Review / Advanced Access (token hanya milik admin aplikasi; lihat §7).
- Penjadwalan lebih sering dari harian sekarang (disiapkan, belum dipasang; §5.6).

**Anti-tujuan**
- Lomba tampil sebagai info resmi tanpa disetujui pengurus.
- Token atau rahasia aplikasi tercetak di log, terkirim ke peramban, atau masuk repo.
- Antrean menumpuk tanpa batas, atau postingan diam-diam hilang.
- Caption yang sama dikirim ke AI berulang kali; *retry storm* ke Meta atau AI.
- Dependency baru (semua dibangun dari yang sudah ada: `fetch`, Zod, Prisma raw SQL, rantai AI Dhana, `ambilAman`).

## 3. Batasan

- **Vercel Hobby**: cron hanya sekali sehari; fungsi maks. 300 detik. Cron harian (`/api/cron/harian`, 08.00 WIB)
  menjalankan radar di `after()` dan berbagi 300 detik dengan radar lomba-web dan sponsor.
- Business Discovery hanya untuk akun target Business/Creator yang tidak dibatasi umur; `media_url` bisa kosong untuk
  sebagian video/reels. Halaman berikutnya dibangun manual dari kursor `after` (jawaban tidak memuat `next`).
- Rantai AI gratis Dhana (Gemini/Groq/Workers AI/…) dengan kuota harian per penyedia.
- Aturan repo: RBAC dua lapis (guard aplikasi + RLS), mutasi lewat `withAuditContext`, respons `sukses/gagal`,
  migrasi idempoten, data ber-scope periode, satu skema Zod untuk form dan server.

## 4. Pendekatan

| | Cara | Untung | Rugi |
|---|---|---|---|
| **A (dipilih)** | Server memanggil Graph API dari cron harian + tombol "Ambil sekarang"; antrean di Postgres; endpoint jalan juga bisa dipanggil penjadwal luar | Rp0, tanpa laptop, resmi, siap dijadwalkan lebih sering | Sekarang sekali sehari |
| B | Seperti A, langsung dijadwalkan tiap 3 jam lewat GitHub Actions | Lebih sering | Satu layanan + rahasia lagi; belum perlu |
| C | Tetap skrip Instaloader (ADR-083) | Sudah jalan | Laptop harus menyala, bisa diblokir, tidak resmi |

Skrip ADR-083 tidak dihapus; kunci postingan sama (kode dari permalink, `validasi.pos_ig`), jadi tidak bentrok.

## 5. Rancangan

### 5.1 Konfigurasi

Rahasia (env Vercel + `.env.local`, server saja, tidak pernah ke klien atau log):
- `INSTAGRAM_ACCESS_TOKEN` — token **baru** (yang lama terlihat di screenshot).
- `INSTAGRAM_BUSINESS_ACCOUNT_ID` — `17841413248416938`.
- `META_APP_ID`, `META_APP_SECRET` — **dibutuhkan** (dokumen Meta, §7): untuk `appsecret_proof` di setiap panggilan,
  token aplikasi `debug_token`, dan pertukaran `fb_exchange_token`. Tanpa keduanya fitur tetap jalan, tetapi panel
  menandai "masa berlaku token tidak bisa diperiksa".
- `META_GRAPH_API_VERSION` — bawaan `v27.0`.

Angka operasional (env opsional, divalidasi Zod, nilai di luar batas aman ditolak ke bawaan; bukan batas resmi Meta):

| Env | Bawaan | Batas aman |
|---|---|---|
| `IG_MAKS_AKUN` | 10 | 1–30 |
| `IG_POS_PERTAMA` | 100 | 10–200 (pengambilan pertama per akun) |
| `IG_POS_BERKALA` | 25 | 5–100 (per akun per jalan) |
| `IG_MAKS_AI_PER_JALAN` | 30 | 1–200 (panggilan AI, caption + visi) |
| `IG_MAKS_DETIK_CRON` | 150 | 30–270 |
| `IG_MAKS_DETIK_TOMBOL` | 240 | 30–280 |
| `IG_AMBANG_KEYAKINAN` | 0.7 | 0–1 |
| `IG_AMBANG_KUOTA_META` | 80 | 10–95 (% `X-App-Usage`) |
| `IG_JADWAL` | `0 1 * * *` | ekspresi cron; hanya untuk tampilan "jadwal berikutnya" |

Semua dibaca satu fungsi `konfigIg()`; tes memeriksa bawaan dan penolakan nilai liar.

### 5.2 Data (migrasi 069, idempoten, RLS menyala)

- `lomba` + kolom nullable: `buka_daftar DATE`, `pelaksanaan DATE`, `pelaksanaan_teks TEXT ≤200`, `biaya TEXT ≤200`,
  `hadiah TEXT ≤500`, `format TEXT CHECK (ONLINE|OFFLINE|HIBRIDA)`, `lokasi TEXT ≤200`, `sasaran TEXT ≤300`,
  `tema TEXT ≤300`, `tautan_panduan TEXT (https, ≤1000)`, `edisi TEXT ≤50`. Tingkat = `kategori` yang ada; deskripsi =
  `keterangan`; sumber, permalink, skor keyakinan, dan riwayat perubahan otomatis di `validasi` (jsonb).
- `ig_akun_sumber`: `username` unik, `aktif`, `ditambah_oleh`, `kursor_baru` (waktu postingan terbaru yang sudah
  masuk antrean), `pertama_selesai`, `terakhir_ambil_ok`, `terakhir_galat`, `terakhir_galat_pada`.
- `ig_antrean` (antrean + jejak proses, satu baris per postingan):
  `kode` PK (kode postingan dari permalink), `media_id`, `akun`, `permalink`, `waktu_pos`, `caption` (dihapus
  setelah selesai), `media` jsonb (jenis + `media_url` gambar ≤3, kedaluwarsa wajar), `hash_caption`,
  `status` (`ANTRE | DIPROSES | SELESAI | GAGAL | KEDALUWARSA`), `hasil` (`LOMBA_BARU | DIPERBARUI | PERPANJANG |
  REPOST | BUKAN_LOMBA | TENGGAT_LEWAT | DUPLIKAT`), `lomba_id`, `percobaan`, `galat`, `pakai_visi`, `diklaim_pada`,
  `selesai_pada`. Indeks `(status, waktu_pos)` dan `hash_caption`.
- `ig_status` (satu baris): `berjalan_sejak` (kunci), `jalan_terakhir` (jsonb ringkasan), `token_berlaku_sampai`,
  `token_akses_data_sampai`, `token_diperiksa_pada`, `token_galat`, `pakai_meta` (jsonb `X-App-Usage` terakhir),
  `jeda_sampai` (diisi saat Meta membatasi).
- `ig_pemakaian_harian` (`tanggal`, `panggilan_meta`, `gagal_meta`, `panggilan_ai`, `visi`, `gagal_ai`) untuk panel.

Semua tabel `ig_*` bukan ber-scope periode (sumber dan antrean bersifat lintas periode); lomba hasilnya tetap
ber-scope periode aktif. RLS: baca/tulis hanya lewat konteks layanan (cron) dan pengurus yang lolos guard (§5.7).

### 5.3 Alur satu jalan

Satu fungsi `jalankanImporIg({ pemicu: 'cron' | 'tombol', batasDetik })`:

1. **Kunci**: `UPDATE ig_status SET berjalan_sejak = now() WHERE berjalan_sejak IS NULL OR berjalan_sejak <
   now() - 10 menit RETURNING` — gagal → jawab "sedang berjalan" (tombol) / lewati (cron). Kunci dilepas di `finally`.
2. **Jeda Meta**: bila `jeda_sampai` belum lewat → lewati tahap ambil, langsung tahap proses.
3. **Token** (maks. sekali per 24 jam): `debug_token` dengan token aplikasi → simpan `expires_at`
   (0 = tidak kedaluwarsa), `data_access_expires_at`, `is_valid`. Tidak sah → catat, lewati tahap ambil.
4. **Ambil** (berurutan per akun aktif, maks. `IG_MAKS_AKUN`, berhenti bila sisa waktu < 40%):
   - Belum `pertama_selesai`: halaman 25 postingan, ikuti kursor `after` sampai `IG_POS_PERTAMA` atau postingan
     lebih tua dari 45 hari. Selain itu: satu halaman `IG_POS_BERKALA`, berhenti di postingan ≤ `kursor_baru`.
   - Masukkan ke `ig_antrean` dengan `ON CONFLICT (kode) DO NOTHING`; perbarui `kursor_baru` setelah sisipan sukses
     (checkpoint per akun).
   - Setiap jawaban: baca `X-App-Usage` (+ `X-Business-Use-Case-Usage` bila ada), simpan; nilai tertinggi ≥
     `IG_AMBANG_KUOTA_META` → hentikan tahap ambil hari itu dan isi `jeda_sampai` (`estimated_time_to_regain_access`
     bila ada, selain itu 60 menit).
   - Galat Meta: 4/17/32/613/80001/80002 → isi `jeda_sampai`, berhenti, **tanpa coba ulang**; 190 → token rusak,
     berhenti; 100/110 (akun tidak ada / bukan Business) → catat di akun, lanjut akun lain; jaringan/5xx → coba ulang
     1× setelah 2–4 detik (jeda acak), lalu catat. Batas waktu permintaan 30 detik.
5. **Proses** (sampai `IG_MAKS_AI_PER_JALAN` panggilan AI atau batas waktu): klaim 1 postingan `ANTRE` terlama
   (`FOR UPDATE SKIP LOCKED`, set `DIPROSES`, `diklaim_pada`), proses, tulis hasil — tiap postingan selesai dalam
   transaksinya sendiri (checkpoint per postingan). `DIPROSES` yang diklaim > 10 menit lalu dianggap terputus dan
   kembali `ANTRE`.
6. **Ringkasan** ke `ig_status.jalan_terakhir` dan log satu baris per akun + satu baris total:
   `[ig] akun=… diambil=… antre=… baru=… diperbarui=… repost=… bukan=… gagal=… ai=… visi=… meta=…%`. URL tanpa
   `access_token`/`appsecret_proof`.

### 5.4 Antrean tidak tumbuh tanpa batas

- Postingan > 45 hari saat diproses → `KEDALUWARSA` tanpa AI.
- `percobaan` ≥ 3 → `GAGAL` permanen (tampil di panel, bisa "Coba lagi" manual).
- Saringan tanpa AI dulu (kata kunci lomba, hash caption kembar) — sebagian besar postingan non-lomba keluar gratis.
- Proses mengambil yang **terbaru dulu** saat antrean > 2× kapasitas harian, supaya info segar tidak tertahan.
- Retensi: baris `SELESAI/KEDALUWARSA/GAGAL` dihapus cron setelah 90 hari; `caption` dan `media` dikosongkan begitu
  selesai.
- Panel memberi peringatan bila antrean > 3× `IG_MAKS_AI_PER_JALAN` (saran: tekan Ambil sekarang atau naikkan batas).

### 5.5 Ekstraksi AI (caption dulu)

1. Saringan kata kunci (seperti ADR-083) → tanpa kata kunci: `BUKAN_LOMBA`.
2. AI membaca caption dengan instruksi ADR-082 yang diperluas: kolom baru + `edisi` + `keyakinan` (0–1) per jawaban;
   `null`/kosong bila tidak tertulis, dilarang menebak. Jawaban divalidasi Zod (`rapikanDraf` diperluas).
3. **Visi** dipicu bila ada gambar, belum pernah `pakai_visi`, sisa anggaran AI ≥ 1, dan salah satu:
   nama kosong; tenggat kosong; tautan pendaftaran kosong; penyelenggara kosong; `keyakinan` <
   `IG_AMBANG_KEYAKINAN`. Gambar diunduh server dengan `ambilAman` (≤ 4 MB, hanya JPG/PNG/WebP) dari `media_url`,
   dipakai sekali, **tidak disimpan**. Carousel: slide pertama, lalu slide kedua bila data penting masih kurang.
   `media_url` kedaluwarsa (403/410) → lanjut dengan hasil caption saja.
4. Gabung: nilai caption yang terisi dipertahankan; kosong diisi dari poster; bila bertentangan untuk tenggat, nama,
   atau tautan, keyakinan diturunkan dan alasannya dicatat (pengurus yang memutuskan).
5. Saringan: khusus siswa sekolah → `BUKAN_LOMBA`; tenggat lewat → `TENGGAT_LEWAT`.

### 5.6 Penjadwalan

- Sekarang: cron harian yang ada memanggil `jalankanImporIg({ pemicu: 'cron', batasDetik: IG_MAKS_DETIK_CRON })` di
  urutan radar (setelah radar lomba-web).
- Masa depan: `POST /api/cron/lomba-ig-graph` dengan `Authorization: Bearer ${CRON_SECRET}` menjalankan hal yang sama,
  sehingga penjadwal luar (GitHub Actions, Vercel Pro) cukup memanggilnya; `IG_JADWAL` hanya untuk menampilkan jadwal
  berikutnya di panel. Tidak ada kode yang berubah untuk menambah frekuensi.

### 5.7 Hak akses (RBAC yang ada)

- Kelola sumber, tombol Ambil sekarang, Coba lagi postingan gagal, lihat panel: `bolehRadarLomba(subjek)` (Internal,
  RnD, Minat Bakat) — sama dengan tombol radar lomba yang ada.
- Menyetujui/menolak kandidat AI: alur yang sudah ada (`verifikasi` / tolak di `lib/departemen/lomba.ts`), berlaku per
  jenis lomba lewat `bolehTulisLomba(subjek, jenis)`. Tidak ada jalur persetujuan baru.
- Cron & endpoint penjadwal: `CRON_SECRET`, konteks layanan.
- Semua mutasi pengurus lewat `withAuditContext`; RLS tabel `ig_*` menolak akses langsung tanpa konteks.

## 6. Deduplikasi

### 6.1 Tingkat postingan (tanpa AI)
1. `kode` postingan / `media_id` → sudah ada di antrean: lewati.
2. Permalink yang sama (kode dari `/p/` atau `/reel/`) → sama dengan 1.
3. `hash_caption` = SHA-256 caption dinormalkan (huruf kecil, tanpa emoji/tagar/mention/URL/spasi ganda) → kembar
   postingan yang sudah selesai: `REPOST` (tautkan ke `lomba_id` yang sama), tanpa AI.

### 6.2 Kunci lomba
Dari hasil AI: `nama_inti` = nama dinormalkan tanpa tahun, nomor edisi ("ke-5", "5th", angka Romawi, "2026"),
dan kata umum ("lomba", "kompetisi", "competition", "national", "tingkat nasional"); `edisi` = tahun atau nomor edisi
yang terbaca; `penyelenggara` dinormalkan.

### 6.3 Pencocokan dengan lomba di periode aktif (status bukan DITOLAK)
Calon cocok bila kemiripan `nama_inti` ≥ 0,85 (atau ≥ 0,7 **dan** penyelenggara mirip ≥ 0,7). Lalu:

| Kondisi | Hasil | Tindakan |
|---|---|---|
| Edisi keduanya terbaca dan berbeda | Lomba baru | Simpan baris baru |
| Periode pendaftaran tidak bertumpang dan berjarak > 120 hari | Lomba baru (edisi lain) | Simpan baris baru |
| Tenggat baru lebih lambat dari tenggat lama | `PERPANJANG` | Perbarui `tenggat`/`tenggat_teks`, catat riwayat di `validasi.riwayat`; lomba TERVERIFIKASI kembali menandai "perlu dicek ulang" tanpa mengubah status |
| Ada kolom kosong di lama yang terisi di baru | `DIPERBARUI` | Isi hanya kolom kosong; tidak menimpa isian pengurus |
| Selain itu | `REPOST` | Tidak ada perubahan |

### 6.4 Kemiripan
Kemiripan trigram (Jaccard 3-gram karakter) di TypeScript, tanpa dependency; dibandingkan terhadap lomba periode
aktif (ratusan baris, murah). `pg_trgm` sudah terpasang tetapi tidak diperlukan.

## 7. Temuan dokumen resmi Meta (diperiksa 2026-12-10)

| Hal | Isi dokumen | Akibat ke rancangan |
|---|---|---|
| Token Business Discovery | Rujukan endpoint menyebut "Facebook User access token" dengan `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement`; ringkasan platform menyebut User **atau** Page token | Token Page diuji dulu; bila ditolak, pakai token User jangka panjang |
| Token User jangka panjang | "generally lasts about 60 days"; tukar lewat `fb_exchange_token` (butuh app secret); "You can not use an expired token…"; tidak memperbarui sendiri bila tidak dipakai lewat SDK | Panel memperingatkan 14 & 7 hari sebelum habis; penukaran ulang sebelum habis **tidak dijamin dokumen** — diperlakukan sebagai langkah manual |
| Token Page jangka panjang | "do not have an expiration date and only expire or are invalidated under certain conditions" (mis. logout/ganti sandi 190/460, izin dicabut 190/458) | Diperiksa harian lewat `debug_token` |
| Pemberitahuan token mati | "Facebook will not notify you that an access token has become invalid." | Pemeriksaan harian + galat 190 menandai token rusak |
| `data_access_expires_at` | Ada di jawaban `debug_token`; dokumen yang terbaca tidak menjelaskan akibatnya | Disimpan dan ditampilkan; tidak diasumsikan |
| `appsecret_proof` | HMAC-SHA256 token dengan app secret; disarankan untuk panggilan server, wajib bila "Require App Secret" dinyalakan | Dikirim di setiap panggilan bila `META_APP_SECRET` ada |
| `debug_token` | Butuh "valid access token" dari aplikasi yang sama; token aplikasi = `client_credentials` atau `{app-id}\|{app-secret}` | Memakai token aplikasi |
| Batas pemakaian | Business Discovery memakai *Platform rate limit* (bukan rumus Instagram 4800×impresi); app-level "200 × jumlah pengguna" per jam; tidak ada angka per pengguna; header `X-App-Usage` (`call_count`, `total_cputime`, `total_time`, persen); kode 4/17/32/613, BUC 80001/80002 | §5.3 langkah 4 |
| Akses Standard vs Advanced | Standard: "only be used by people who have roles on them…"; Advanced untuk melayani akun yang tidak dimiliki **dan** dipakai pengguna tanpa peran, butuh App Review + Business Verification | Tetap Standard (Development). Dokumen tidak eksplisit untuk kasus Business Discovery terhadap akun pihak ketiga dengan token admin; uji Explorer pemilik sudah berhasil |
| Business Verification | "If your app will only be used by app users who have a role on the app itself you do not need to complete verification" | Tidak diperlukan |

## 8. Kepatuhan Meta & konten pihak ketiga

Dokumen yang relevan:
- Platform Terms 3.d: hapus Data Platform "segera" bila tidak lagi diperlukan untuk tujuan sah, atau bila diminta Meta
  atau pengguna. Terms 4: wajib kebijakan privasi yang menjelaskan data yang diproses dan cara meminta penghapusan.
- Developer Policy 6.1: patuhi batasan pemilik atas foto/video Instagram. **6.2: jangan memakai Platform Instagram
  untuk "menampilkan Konten Pengguna, mengimpor atau mencadangkan konten … tanpa izin sebelumnya dari kami".**

Cara rancangan ini menyesuaikan:
- Yang disimpan permanen hanya **fakta lomba** (nama, tanggal, biaya, tautan pendaftaran penyelenggara) dalam kata-kata
  sendiri hasil ringkasan, plus nama akun sumber dan permalink ke postingan asli. Tidak ada gambar, video, atau caption
  utuh yang disimpan atau ditampilkan ulang.
- Caption dan `media_url` hanya ada di antrean selama diproses, dikosongkan saat selesai, baris dihapus setelah 90 hari.
- Gambar diunduh hanya untuk dibaca AI saat itu juga, tidak disimpan.
- Hanya untuk pengurus internal HMIF (bukan situs publik).
- Akun sumber bisa dinonaktifkan kapan saja; permintaan penghapusan dilayani dengan menghapus baris lomba/antrean akun itu.

**Risiko yang tersisa (keputusan pemilik):** 6.2 melarang "mengimpor konten" tanpa izin Meta. Rancangan ini menyimpan
fakta turunan, bukan konten, tetapi dokumen tidak menarik garis tegas. Akun sumber sebaiknya dikabari / diminta izin,
dan aplikasi Meta perlu URL kebijakan privasi sebelum keluar dari mode Development.

## 9. Antarmuka (pola PanelLomba yang ada)

Tab Lomba → bagian **Sumber Instagram** (hanya untuk yang lolos `bolehRadarLomba`):
- Kartu ringkas: ambil terakhir yang berhasil, jadwal berikutnya (dari `IG_JADWAL`, WIB), status jalan (berjalan /
  siap / jeda Meta sampai …), token berlaku sampai (atau "tidak kedaluwarsa" / "rusak — minta Admin mengganti" /
  "tidak bisa diperiksa"), pemakaian Meta terakhir (%), AI hari ini (panggilan, visi, gagal).
- Angka antrean: menunggu, diproses, selesai 7 hari (rincian hasil), gagal (dengan tombol Coba lagi).
- Daftar akun: username, aktif, ambil terakhir, galat terakhir; tambah akun, nonaktifkan/aktifkan.
- Tombol **Ambil sekarang** (3×/jam): memulai jalan di latar (`after()`), panel memuat ulang tiap 5 detik selama
  berjalan; bila sedang berjalan → "Sedang berjalan sejak …".
- Form/kartu lomba: bagian "Detail" berlipat untuk kolom baru; kandidat AI menampilkan @sumber, tautan postingan,
  keyakinan, dan catatan perpanjangan. Pembaca poster/link (ADR-082) dan aksi Dhana `lomba.buat` ikut mengisi kolom baru.

## 10. Pengujian

- **Unit** (tanpa jaringan): `konfigIg`, penyusun query & kursor, pengurai jawaban Graph (IMAGE/CAROUSEL/VIDEO,
  `media_url` kosong), kode dari permalink, pengurai `X-App-Usage`/`X-Business-Use-Case-Usage`, penggolong galat Meta,
  `appsecret_proof`, normalisasi & hash caption, `nama_inti` & `edisi`, kemiripan trigram, tabel keputusan dedup §6.3,
  aturan pemicu visi, penggabungan caption+poster, perapian kolom baru.
- **Klien Graph dengan `fetch` palsu** yang mengembalikan bentuk jawaban nyata (termasuk header kuota dan galat 4/190)
  — untuk logika, bukan bukti integrasi.
- **DB (`hmif_uji`)**: kunci jalan bersamaan, klaim `SKIP LOCKED`, pemulihan `DIPROSES` basi, checkpoint per akun,
  kedaluwarsa & percobaan maks., retensi 90 hari, perpanjangan tenggat, isi kolom kosong, RLS.
- **E2E**: form lomba menyimpan kolom baru; panel Sumber Instagram tambah/nonaktifkan akun dan menampilkan status.
- **Uji sungguhan (syarat menyatakan berhasil)**: `scripts/cek-ig-graph.ts` memakai kredensial asli dari env, menulis
  hanya ke `hmif_uji`, melaporkan: token (`debug_token`), postingan terbaca per akun, halaman kedua (kursor), header
  kuota, hasil AI caption/visi, keputusan dedup. Tanpa keberhasilan skrip ini integrasi **tidak** dinyatakan berhasil;
  laporan memisahkan "dibangun", "diuji tiruan", "diuji dengan Meta sungguhan", dan "menunggu konfigurasi".

## 11. Yang harus dikerjakan pemilik di Meta

1. Buat token User baru di Graph API Explorer (aplikasi ScrapersPro API) dengan `instagram_basic`,
   `instagram_manage_insights`, `pages_read_engagement`, `pages_show_list`, `business_management`.
2. Perpanjang di Access Token Debugger (*Extend Access Token*) → token User ±60 hari.
3. Dengan token itu, `GET /me/accounts` → ambil `access_token` Page `1528554640336812` (token Page jangka panjang).
4. Salin App ID dan App Secret (App settings → Basic).
5. Isi `INSTAGRAM_ACCESS_TOKEN` (token Page dulu), `INSTAGRAM_BUSINESS_ACCOUNT_ID`, `META_APP_ID`, `META_APP_SECRET` di
   Vercel (Sensitive) dan `.env.local`, lalu Redeploy. Skrip uji akan memberi tahu bila token Page ditolak → ganti
   dengan token User jangka panjang dan catat untuk diperbarui tiap ±55 hari.
6. Biarkan aplikasi di mode Development. Sebelum dipakai lebih luas: URL kebijakan privasi dan pertimbangkan izin
   akun sumber (§8).

## 12. Keputusan perancang (bisa dikoreksi pemilik)

- Jadwal tetap harian; endpoint penjadwal luar disiapkan, belum dipasang.
- Coba ulang hanya untuk galat jaringan/5xx (1×, jeda acak); pembatasan Meta → jeda, tanpa coba ulang.
- Akun diambil berurutan (konkurensi 1): untuk ≤ 10 akun sekali sehari, paralel tidak menghemat apa pun dan
  memperbesar risiko pembatasan.
- Kemiripan dengan trigram, bukan embedding.
- Jenis lomba ditebak per postingan (akun seperti @infolomba memuat keduanya).
- Format ONLINE/OFFLINE/HIBRIDA; biaya & hadiah teks bebas.
