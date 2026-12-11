# ADR-085 — Impor info lomba lewat Instagram Graph API (Business Discovery)

- **Status:** Diterima — dibangun dan diuji dengan tiruan; **menunggu uji sungguhan** dengan kredensial Meta
- **Tanggal:** 2026-12-10
- **Terkait:** ADR-073 (radar lomba otomatis), ADR-082 (info lomba hybrid), ADR-083 (impor caption lokal), ADR-009 (satu cron)
- **Rancangan lengkap:** `docs/superpowers/specs/2026-12-10-ig-graph-lomba-design.md`
- **Rencana:** `docs/superpowers/plans/2026-12-10-ig-graph-lomba.md`

## Konteks

Info lomba paling banyak beredar di Instagram (@infolomba, @csrelatedcompetitions). ADR-083 membaca caption lewat
skrip di laptop pengurus, yang rapuh dan bergantung pada satu komputer. Pemilik sudah menyiapkan aplikasi Meta
"ScrapersPro API" (Graph API v27.0) dengan akun Instagram Business penghubung `17841413248416938` (Page
`1528554640336812`) dan menguji Business Discovery terhadap @infolomba.

## Keputusan

1. **Business Discovery, server-side saja.** `GET /{igId}?fields=business_discovery.username(U){…media.limit(N)…}`
   (`lib/ig/graph.ts`). Token hanya di env server; `appsecret_proof` dikirim bila `META_APP_SECRET` ada; pesan galat
   disamarkan (`samarkan`). Kursor `after` dibangun manual (`media.after(C)`).
2. **Antrean persisten dengan checkpoint** (`ig_antrean`, migrasi 069, `lib/ig/antrean.ts`): ambil → antre → proses
   satu per satu. Kunci jalan di `ig_status.berjalan_sejak` (basi 10 menit), klaim `FOR UPDATE SKIP LOCKED`, klaim
   basi kembali ke antre, maks. 3 percobaan lalu GAGAL ("Coba lagi" di panel), postingan > 45 hari KEDALUWARSA,
   antrean > 2× anggaran AI → terbaru dulu. Checkpoint per akun (`kursor_baru`) dan per postingan. Klaim basi yang
   sudah 3× juga menjadi GAGAL (postingan yang selalu memutus fungsi tidak memblokir antrean). Postingan baru dimulai
   hanya bila sisa waktu jalan ≥ 60 detik. Pengambilan berkala memakai halaman `IG_POS_BERKALA` dan terus mengikuti
   kursor sampai checkpoint tercapai (maks. `IG_POS_PERTAMA`), jadi celah karena cron terlewat tidak hilang.
3. **Ekstraksi caption dulu, visi bila perlu** (`lib/ig/ekstrak.ts`): poster (≤ 2 slide) dibaca hanya bila nama,
   tenggat, penyelenggara, atau tautan pendaftaran kosong, atau keyakinan < `IG_AMBANG_KEYAKINAN`. Caption dan
   poster yang bertentangan menurunkan keyakinan dan dicatat. Kata kunci lomba dicek setelah huruf gaya Unicode
   dinormalkan. Info yang hanya ada di poster tetapi posternya tak bisa dibuka → GAGAL ("Poster tidak bisa dibuka",
   tampil di panel), bukan "bukan lomba"; bila anggaran AI habis sebelum poster dibaca → kembali ke antrean.
4. **Dedup bertingkat** (`lib/ig/dedup.ts`): kode postingan → hash caption ternormalisasi (repost lintas akun tanpa
   AI; hanya bila caption ternormalisasi ≥ 40 karakter, karena caption pendek seperti "Link di bio #lomba" dipakai
   banyak lomba) → nama inti + penyelenggara (trigram) dengan edisi dan periode pendaftaran pembeda; penyelenggara
   yang keduanya terisi dan jauh berbeda (< 0,4) berarti lomba lain walau namanya sama. Hasil: LOMBA_BARU
   (KANDIDAT_AI, alur persetujuan ADR-073), PERPANJANG (tenggat lebih akhir, `validasi.riwayat`), DIPERBARUI (hanya
   kolom kosong), REPOST. PERPANJANG dan DIPERBARUI pada lomba TERVERIFIKASI menandai `validasi.perlu_cek_ulang`.
5. **Kolom detail lomba baru** (pilihan pemilik): `buka_daftar`, `pelaksanaan`, `pelaksanaan_teks`, `biaya`,
   `hadiah`, `format`, `lokasi`, `sasaran`, `tema`, `tautan_panduan`, `edisi`; ikut di form, Dhana, dan ekstraksi.
6. **Pemicu:** cron harian yang ada (radar `instagram`, terakhir, memakai sisa waktu ≤ `IG_MAKS_DETIK_CRON`),
   endpoint penjadwal luar `/api/cron/lomba-ig-graph` (`CRON_SECRET`), dan tombol "Ambil sekarang" (`after()`,
   3×/jam). Dua jalan tidak pernah bersamaan.
7. **Pemantauan nyata:** header `X-App-Usage` / `X-Business-Use-Case-Usage` disimpan; ≥ `IG_AMBANG_KUOTA_META`% atau
   kode 4/17/32/613/80001/80002 → jeda (waktu pulih dari header, bawaan 60 menit). Token diperiksa ≤ 1×/24 jam lewat
   `debug_token`; galat 190 menandai token rusak. Panel: terakhir berhasil, jadwal berikutnya, antrean, gagal,
   pemakaian AI harian (`ig_pemakaian_harian`), kuota Meta, masa berlaku token (peringatan ≤ 14 hari).
8. **Akses:** kelola akun, tombol, dan panel hanya pengelola daftar lomba (`bolehRadarLomba`: INT, RND, MIKAT);
   persetujuan lomba memakai alur verifikasi yang ada. Tabel `ig_*` RLS menyala tanpa hak `anon`/`authenticated`.
9. **Batas dapat diatur lewat env** (`lib/ig/konfig.ts`), nilai di luar rentang aman kembali ke bawaan.
   Tidak ada dependency baru.

10. **Volume dan tampilan (permintaan pemilik 2026-12-11: "jangan terlalu strict", banyak data, nanti disortir).**
    Antrean dibaca 3 postingan bersamaan (`IG_PARALEL`), anggaran 90 panggilan AI per jalan; tiap postingan yang
    sedang dibaca memesan 1 panggilan agar anggaran tidak terlampaui, keputusan dedup + simpan tetap satu per satu,
    dan caption kembar menunggu kembarannya (REPOST tanpa AI). Lomba untuk umum tidak lagi dibuang (hanya yang khusus
    pelajar SD–SMA); kata kunci ditambah paper, LKTI, BPC, debat, pitching. Sumber diperluas ke 9 akun aktif yang
    diperiksa lewat Business Discovery. Daftar lomba bawaan "Mendatang" (semua yang masih buka) dengan cari, saring
    jenis (Esai, Karya tulis & paper, Business plan, Teknologi, Lainnya — `lib/departemen/kelompok-lomba.ts`), urutan,
    dan detail yang bisa dibuka; "Per bulan" tetap untuk ekspor Excel.
11. **Cakupan topik (pemilik 2026-12-11): tidak hanya IT.** Esai, paper, BPC, lingkungan, pertanian, kesehatan, dll.
    tetap masuk; yang tidak dimasukkan sama sekali hanya pidato/speech (termasuk storytelling, MC, news anchor),
    hukum (moot court, peradilan semu), dan puisi/sastra lisan (`lombaDikecualikan`, dinilai dari nama, dan bidang
    bila satu topik). Berlaku untuk Instagram dan radar infolomba.id/berita; radar menambah kategori Paper, Artikel,
    Teknik, Challenge, Cerdas Cermat, Infografis, Poster. Pengambilan pertama per akun naik ke 300 postingan
    (halaman 50) agar akun yang sangat aktif seperti @infolomba tercakup ±45 hari. Keputusan simpan paralel mengikuti
    urutan klaim (giliran), sehingga hasilnya identik dengan pemrosesan satu per satu.
    Caption yang judulnya jelas lomba puisi/pidato/hukum tanpa cabang lain dibuang sebelum AI
    (`captionDikecualikan`). Satu kegagalan AI tidak lagi menghentikan jalan; berhenti setelah 3 gagal beruntun.
    Uji nyata 2026-12-11: @lombaonline dan @lombaterbaru ternyata hampir seluruhnya lomba puisi (0 dari 114 lolos),
    sehingga dinonaktifkan.

## Temuan dokumen Meta (diperiksa 2026-12-10)

Ringkasan; tabel lengkap di spec §7.
- Business Discovery: rujukan endpoint menyebut token User (`instagram_basic`, `instagram_manage_insights`,
  `pages_read_engagement`); ringkasan platform menyebut User atau Page. Token Page diuji dulu.
- Token User jangka panjang ±60 hari; perpanjangan sebelum habis tidak dijamin dokumen → langkah manual.
  Token Page jangka panjang tidak punya tanggal habis, tetapi bisa batal (190/460, 190/458). Meta tidak memberi tahu
  bila token mati → pemeriksaan harian.
- Business Discovery memakai Platform rate limit (app-level, tanpa angka per pengguna) → pantau header.
- Akses Standard cukup untuk pengguna yang punya peran di aplikasi; Business Verification tidak diperlukan.

## Kepatuhan

- Disimpan permanen hanya fakta lomba dalam kata-kata ringkasan + akun sumber + permalink. Caption dan URL media
  dikosongkan saat selesai diproses; baris antrean dihapus setelah 90 hari (cron harian); gambar tidak disimpan.
  Pengecualian: postingan GAGAL menyimpan caption (tanpa URL media) agar pengurus bisa menekan "Coba lagi"; ikut
  terhapus oleh retensi 90 hari.
- Hanya untuk pengurus internal. Akun sumber bisa dinonaktifkan kapan saja.
- **Risiko tersisa:** Developer Policy 6.2 melarang memakai Platform Instagram untuk mengimpor konten tanpa izin
  Meta. Rancangan ini menyimpan fakta, bukan konten, tetapi tafsir akhirnya milik Meta. Sebelum dipakai lebih luas:
  URL kebijakan privasi (Platform Terms 4) dan izin dari akun sumber.

## Uji

- Tiruan: unit `lib/ig/__tests__/*.test.ts`, DB `lib/ig/__tests__/db.test.ts` (hmif_uji, berurutan),
  e2e `e2e/lomba-ig.spec.ts`. **Ini bukan bukti integrasi Meta.**
- Sungguhan (wajib sebelum integrasi disebut berhasil):
  `npm run uji -- npx tsx scripts/cek-ig-graph.ts infolomba csrelatedcompetitions`. Hasil 2026-12-11: **LULUS**
  dengan token User baru (v27.0, database uji). Per akun: 2 halaman × 10 postingan, paging mundur benar, kuota Meta
  2%. Satu jalan penuh: 194 postingan masuk antrean, 16 diproses (8 lomba baru KANDIDAT_AI, 7 bukan lomba, 1 repost),
  23 panggilan AI (7 visi), kuota Meta 6%, 103 detik. Uji ketiga dengan token Page hasil tukar
  token User 60 hari: `debug_token` sah, tidak kedaluwarsa, akses data sampai 2027-03-11 — panel kini
  memperingatkan batas akses data itu juga (token abadi tetap berhenti bila izin data habis).
- Tinjauan seluruh branch (2026-12-10) menemukan 2 kritis, 6 penting, 6 minor; semuanya diperbaiki dengan tes yang
  gagal dulu (lihat commit "IG Graph: perbaikan tinjauan").

## Akibat

- Skrip lokal ADR-083 tidak lagi diperlukan setelah uji sungguhan lulus; dibiarkan sebagai cadangan.
- Bila token Page ditolak Business Discovery, pemilik memakai token User jangka panjang dan memperbaruinya tiap
  ±55 hari (panel memperingatkan).
