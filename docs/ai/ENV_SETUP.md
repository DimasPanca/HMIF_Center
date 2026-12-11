# ENV_SETUP — Cara mengisi `.env.local`

Panduan langkah demi langkah untuk mendapatkan setiap nilai environment variable.
Dibuat oleh **T-003**, dipakai oleh **T-004** (provisioning) dan setiap orang yang menyiapkan mesin baru.

```bash
cp .env.example .env.local
# isi nilainya mengikuti panduan di bawah
npx tsx scripts/check-env.ts     # sebelum scaffold selesai
npm run check:env                # setelah T-010
```

> `.env.local` **tidak pernah** masuk version control. Bila nilainya bocor, ganti (rotate) di dashboard, jangan hanya menghapus berkasnya.

---

## 1. Neon — database dan storage (ADR-078)

Sejak 2026-12-06 database dan berkas pindah dari Supabase ke **Neon** (proyek di Singapura, `ap-southeast-1`).
Login tidak lagi lewat Supabase Auth — lihat [ADR-078](../adr/ADR-078-pindah-ke-neon.md).

### 1.1 Connection string database

Dashboard Neon → proyek → **Connect**. Dibutuhkan **dua** nilai:

| Variable | Mode | Dipakai |
|---|---|---|
| `DATABASE_URL` | **Pooled** (host berakhiran `-pooler`), tambahkan `pgbouncer=true` | Runtime aplikasi (Prisma lewat `@prisma/adapter-neon`, middleware lewat driver HTTP Neon) |
| `DIRECT_URL` | **Direct** (host tanpa `-pooler`) | Migrasi, `db:test`, skrip administratif |

```
# DATABASE_URL — pooled
postgresql://neondb_owner:<PASSWORD>@ep-<id>-pooler.<region>.aws.neon.tech/neondb?sslmode=require&pgbouncer=true

# DIRECT_URL — direct
postgresql://neondb_owner:<PASSWORD>@ep-<id>.<region>.aws.neon.tech/neondb?sslmode=require
```

Hapus `channel_binding=require` bila dashboard menambahkannya. Database produksi: `neondb`; database uji:
`hmif_uji` di endpoint yang sama (bagian 9). Aplikasi butuh **Node 22** (WebSocket bawaan untuk driver Neon).

**Database baru dari kosong:** pasang shim fungsi khas Supabase dulu, baru migrasi.

```bash
npx tsx --env-file=.env.neon scripts/neon-shim.ts     # auth.uid(), peran anon/authenticated/service_role, schema extensions
npx tsx --env-file=.env.neon scripts/db.ts migrate
npm run db:ping                                       # koneksi, extension, tabel login, bucket
```

### 1.2 Storage — Neon Object Storage (S3-compatible)

| Variable | Isi |
|---|---|
| `STORAGE_DRIVER` | `s3` (kosong = `s3`) |
| `AWS_ENDPOINT_URL_S3` | endpoint S3 dari dashboard Neon |
| `AWS_REGION` | region dari dashboard |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | **RAHASIA.** Kunci akses storage |
| `STORAGE_BUCKET_PRIVATE` / `STORAGE_BUCKET_PUBLIC` | `hmif-private` / `hmif-public` (bawaan) |

| Bucket | Akses | Isi |
|---|---|---|
| `hmif-private` | Hanya signed URL ≤ 1 jam | Turunan nota, TTD, dokumen, template, backup, sertifikat ([ADR-011](../adr/ADR-011-privasi-turunan-nota.md)) |
| `hmif-public` | Lewat rute `/api/berkas-publik/<key>` | Hanya `avatar/` dan `aset/` |

Bucket tidak pernah dibuka publik langsung; rute aplikasi menolak key di luar prefix publik.

### 1.3 Kunci AI (Dhana)

| Variable | Diambil dari | Catatan |
|---|---|---|
| `GEMINI_API_KEY` | Google AI Studio → API key | **RAHASIA.** Untuk Dhana (ADR-060); server saja, tanpa awalan `NEXT_PUBLIC_`. Kosong = Dhana menjawab "belum dikonfigurasi". |
| `GEMINI_MODEL` | — | Opsional, bawaan `gemini-2.5-flash`. |
| `GROQ_API_KEY` | console.groq.com → API Keys (`gsk_…`) | **RAHASIA.** Cadangan pertama Dhana bila Gemini gagal (ADR-063). Model: `GROQ_MODEL`, bawaan `openai/gpt-oss-120b`. |
| `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` | dash.cloudflare.com → AI → Workers AI → *Use REST API* (token izin Workers AI) dan account id | **RAHASIA.** Cadangan kedua Dhana (ADR-080), 10.000 neuron/hari gratis. Keduanya wajib. Model: `CLOUDFLARE_MODEL`, bawaan `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. |
| `SAMBANOVA_API_KEY` | cloud.sambanova.ai → API Keys | **RAHASIA.** Cadangan ketiga (ADR-080). Model: `SAMBANOVA_MODEL`, bawaan `Meta-Llama-3.3-70B-Instruct`. |
| `OPENROUTER_API_KEY` | openrouter.ai → Keys (`sk-or-…`) | **RAHASIA.** Cadangan keempat Dhana. Model: `OPENROUTER_MODEL`, bawaan `openai/gpt-4o-mini` (memakai saldo OpenRouter). |
| `NVIDIA_API_KEY` | build.nvidia.com → Get API Key (`nvapi-…`) | **RAHASIA.** Cadangan terakhir (ADR-080), kredit uji terbatas. Model: `NVIDIA_MODEL`, bawaan `meta/llama-3.3-70b-instruct`. |
| `DHANA_PENYEDIA` | — | Hanya uji lokal/e2e: `palsu` memakai penyedia palsu deterministik. Diabaikan di produksi; **jangan** diisi di Vercel. |
| `CF_REALTIME_APP_ID` + `CF_REALTIME_APP_TOKEN` | dash.cloudflare.com → Realtime → SFU → *Create application* (App ID + App token) | **RAHASIA.** Media Rapat Daring (ADR-084), gratis 1.000 GB/bulan bersama TURN. Kosong = halaman Rapat menampilkan "belum disiapkan Admin". |
| `CF_TURN_KEY_ID` + `CF_TURN_KEY_TOKEN` | dash.cloudflare.com → Realtime → TURN → *Create TURN key* | **RAHASIA.** Opsional, untuk jaringan ketat (kampus). Kosong = STUN saja. |
| `RAPAT_SFU` | — | Hanya uji lokal/e2e: `palsu` = rapat tanpa media. Diabaikan di produksi; **jangan** diisi di Vercel. |
| `INSTAGRAM_ACCESS_TOKEN` | developers.facebook.com → Graph API Explorer → aplikasi ScrapersPro API → token Page jangka panjang (lihat ADR-085) | **RAHASIA.** Impor lomba dari Instagram Graph API (ADR-085). Kosong = panel Sumber Instagram "belum disiapkan Admin". |
| `INSTAGRAM_BUSINESS_ACCOUNT_ID` | ID akun Instagram Business penghubung (`17841413248416938`) | Wajib bersama token. |
| `META_APP_ID` + `META_APP_SECRET` | App settings → Basic | **RAHASIA (secret).** Untuk `appsecret_proof` dan pemeriksaan masa berlaku token (`debug_token`). Kosong = impor tetap jalan, panel menandai token "tidak bisa diperiksa". |
| `META_GRAPH_API_VERSION` | — | Opsional, bawaan `v27.0`. |
| `IG_MAKS_AKUN`, `IG_POS_PERTAMA`, `IG_POS_BERKALA`, `IG_MAKS_AI_PER_JALAN`, `IG_PARALEL`, `IG_MAKS_DETIK_CRON`, `IG_MAKS_DETIK_TOMBOL`, `IG_AMBANG_KEYAKINAN`, `IG_AMBANG_KUOTA_META`, `IG_JADWAL` | — | Opsional. Bawaan 10, 300, 25, 90, 3, 150, 240, 0.7, 80, `0 1 * * *`. `IG_PARALEL` = jumlah postingan yang dibaca AI bersamaan (1–6). `IG_POS_PERTAMA` juga batas postingan per akun per jalan berkala; `IG_POS_BERKALA` = ukuran halaman jalan berkala. Nilai di luar batas aman kembali ke bawaan (`lib/ig/konfig.ts`). |

### 1.4 Extension database

`uuid-ossp`, `btree_gist`, dan `pg_trgm` dipasang migrasi di schema `extensions`
([ADR-020](../adr/ADR-020-schema-extension.md)); `npm run db:ping` memeriksanya. Tanpa `btree_gist`
seluruh anti-bentrok proker gagal (INV-09).

---

### 1.5 Instagram Graph API — impor lomba (ADR-085)

Kunci ada di tabel 1.3. Langkah pemilik di developers.facebook.com (aplikasi **ScrapersPro API**, tetap mode Development):

1. **Graph API Explorer** → buat token User **baru** (token lama sempat terlihat di tangkapan layar) dengan izin
   `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement`, `pages_show_list`, `business_management`.
2. **Access Token Debugger** → *Extend Access Token* → token User ±60 hari.
3. Dengan token itu: `GET /me/accounts` → salin `access_token` milik Page `1528554640336812` (token Page jangka panjang).
4. **App settings → Basic** → salin App ID dan App Secret.
5. Isi `INSTAGRAM_ACCESS_TOKEN` (token Page dulu), `INSTAGRAM_BUSINESS_ACCOUNT_ID=17841413248416938`, `META_APP_ID`,
   `META_APP_SECRET` di `.env.local`, lalu uji sungguhan ke database uji:
   `npm run uji -- npx tsx scripts/cek-ig-graph.ts infolomba csrelatedcompetitions`
   (kode keluar 0 = lulus; skrip tidak pernah mencetak token).
6. Bila skrip melaporkan token ditolak (`TOKEN` / 190) → pakai token User jangka panjang dari langkah 2 dan catat
   untuk diperbarui tiap ±55 hari (panel memperingatkan ≤ 14 hari sebelum habis).
7. Setelah lulus: isi keempat kunci yang sama di Vercel (tandai **Sensitive**), lalu **Redeploy**.
8. Token Page dari token User 60 hari tidak kedaluwarsa, tetapi Meta memutus **akses data** ±90 hari setelah izin
   terakhir diberikan (`data_access_expires_at`). Panel memperingatkan ≤ 14 hari sebelumnya; perbarui dengan
   mengulang langkah 1–3 lalu mengganti `INSTAGRAM_ACCESS_TOKEN` di `.env.local` dan Vercel.

Jangan pernah menempel token di chat, berkas repo, atau tangkapan layar.

## 2. Aplikasi

| Variable | Nilai | Cara mendapatkan |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` saat pengembangan | Di produksi: URL deployment Vercel |
| `SCHEMA_VERSION` | `1` | Dinaikkan manual saat skema berubah tidak kompatibel. Ditulis ke `manifest.json` backup sebagai `versiSkema`; restore menolak bundel ber-versi lain (T-110/T-112) |
| `BACKUP_BATAS_VOLUME_MB` | `45` (opsional) | Batas isi satu volume `files/storage-archive*.zip` |
| `PG_DUMP_PATH` | kosong (opsional) | Path binary `pg_dump` bila tidak di PATH. Tanpa binary (Vercel), backup memakai dump data per tabel dan mencatatnya di manifest |
| `MAX_UPLOAD_BYTES` | `15728640` | 15 MB, ditetapkan [ADR-014](../adr/ADR-014-batas-upload-nota.md) |

### `CRON_SECRET`

Rahasia acak untuk memverifikasi bahwa request cron benar-benar datang dari Vercel ([ADR-009](../adr/ADR-009-strategi-cron.md)).

```bash
openssl rand -base64 32
```

Nilai yang sama dipasang di **Vercel → Project Settings → Environment Variables**.

---

## 3. Konversi PDF — `PDF_ENABLED`

Diatur [ADR-010](../adr/ADR-010-strategi-pdf.md). **Nilai awal `false`.**

| Nilai | Perilaku sistem |
|---|---|
| `false` | DOCX-only. Opsi PDF tidak dirender di UI, server menolak permintaan PDF dengan pesan jelas |
| `true` | PDF tersedia. Wajib mengisi `GOTENBERG_URL` **atau** `SOFFICE_PATH` |

Jangan mengubah ke `true` sebelum terbukti bahwa teks pada PDF hasil **dapat diseleksi** — bukan hasil rasterisasi.

`GOTENBERG_URL` diperoleh setelah men-deploy Gotenberg sebagai layanan terpisah (Railway atau Fly.io).
Vercel serverless tidak dapat menjalankan LibreOffice, sehingga `SOFFICE_PATH` hanya relevan saat pindah ke VPS.

---

## 4. Google Drive — fase berikutnya

`GDRIVE_ENABLED=false` sampai Service Account HMIF tersedia.
Selama `false`, `GDRIVE_SERVICE_ACCOUNT_JSON` dan `GDRIVE_BACKUP_FOLDER_ID` boleh kosong dan backup tetap tersimpan di bucket privat Neon.

---

## 5. Daftar periksa

- [ ] `.env.local` ada dan **tidak** muncul di `git status`
- [ ] `npm run check:env` melaporkan **LULUS**
- [ ] `DATABASE_URL` (pooled) dan `DIRECT_URL` (direct) **berbeda**
- [ ] `npm run db:ping` lulus: koneksi, extension, tabel `kredensial`/`sesi_login`, bucket privat menolak akses anonim
- [ ] `AWS_SECRET_ACCESS_KEY` dan URL database tidak pernah muncul di berkas ber-`"use client"` (`npm run check:secrets`)

## 6. Bila kredensial bocor

1. Dashboard Neon → **Roles → Reset password** untuk `neondb_owner`, lalu perbarui `DATABASE_URL`/`DIRECT_URL`
   di `.env.local`, `.env.test`, dan Vercel.
2. Dashboard Neon → **Object Storage → Access keys**: buat kunci baru, hapus yang lama, perbarui `AWS_*`.
3. Bangkitkan ulang `CRON_SECRET` dan perbarui di Vercel.
4. Periksa `audit_log` untuk aktivitas yang tidak dikenali selama rentang kebocoran.

---

## 7. Deploy ke Vercel

Diperiksa pada T-038. `npm run build` lulus **dengan maupun tanpa** `.env.local`,
jadi build Vercel tidak akan gagal hanya karena environment variable belum
diisi — kegagalannya baru muncul saat request pertama yang menyentuh database.
Itu disengaja: `lib/db/connection.ts` gagal-cepat dengan pesan yang menyebut
nama variabelnya.

### Yang wajib diisi di Vercel

**Project Settings → Environment Variables**, untuk environment *Production*
dan *Preview*:

| Variable | Catatan |
|---|---|
| `DATABASE_URL` | Neon **pooled** + `pgbouncer=true`. Password wajib URL-encoded |
| `DIRECT_URL` | Neon **direct**. Dipakai skrip admin, bukan runtime |
| `STORAGE_DRIVER` | `s3` |
| `AWS_ENDPOINT_URL_S3`, `AWS_REGION` | dari dashboard Neon Object Storage |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | **jangan pernah** diberi awalan `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_APP_URL` | URL deployment, tanpa garis miring di akhir |
| `CRON_SECRET` | nilai sama dengan yang dipakai penjadwal |
| `SCHEMA_VERSION`, `MAX_UPLOAD_BYTES`, `STORAGE_BUCKET_*` | sesuai `.env.example` |

Sejak ADR-078 `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, dan `SUPABASE_SECRET_KEY`
**dihapus** dari Vercel.

`PDF_ENABLED` dan `GDRIVE_ENABLED` tetap `false` sampai fase yang bersangkutan.

### Yang tidak perlu

- **`vercel.json` belum diperlukan.** Next.js App Router terdeteksi otomatis.
  Berkas itu baru dibutuhkan saat endpoint `/api/cron/harian` ada, untuk
  mendaftarkan Vercel Cron ([ADR-009](../adr/ADR-009-strategi-cron.md)).
- **Migrasi tidak dijalankan Vercel.** `npm run db:migrate` dijalankan manual
  dari mesin pengembang lewat `DIRECT_URL`. Menjalankannya saat build akan
  membuat dua deployment bersamaan saling menimpa state migrasi.

### Node

`engines.node` = `22.x` (`.nvmrc` = 22). Node 22 wajib: driver Neon memakai WebSocket bawaan.

---

## 8. Konsekuensi RLS bagi sisi antarmuka

Ditetapkan migrasi `015b` dan `015c`. **Perlu diketahui siapa pun yang
menggarap halaman**, karena gejalanya bukan error melainkan halaman kosong.

1. **Role `anon` tidak memperoleh hak apa pun.** Sebelum pengguna login,
   konteks database memakai role `anon`. Setiap query ke tabel `public` akan
   mengembalikan **nol baris tanpa pesan error**. Jadi halaman yang menampilkan
   data wajib berada di balik autentikasi; halaman publik tidak akan pernah
   menampilkan apa pun.

2. **Setelah login, role menjadi `authenticated`,** dan yang terlihat dibatasi
   policy per peran. Pengguna tanpa baris `user_role` pada periode `AKTIF`
   diperlakukan seperti tidak punya peran: ia melihat data yang policy-nya
   `USING (true)` saja, dan tidak dapat menulis apa pun.

3. **Penolakan baca tidak melempar error.** RLS menyaring baris, bukan menolak
   query. Daftar yang kosong bisa berarti "memang tidak ada data" atau "tidak
   berhak melihat" — antarmuka perlu membedakan keduanya dari peran pengguna,
   bukan dari ada tidaknya error.

4. **Penolakan tulis melempar error** dengan kode `42501`
   (`new row violates row-level security policy`). Pesan itu tidak layak
   ditampilkan apa adanya kepada pengguna.

5. **Setiap view baru wajib `WITH (security_invoker = true)`.** Tanpa itu view
   berjalan dengan hak pemiliknya dan menembus seluruh policy.
   `npm run rls:coverage` menggagalkan build bila ada view yang melanggar.

---

## 9. Database uji (`.env.test`)

Database produksi (`neondb`) berisi **data aktual**. Semua pengujian yang menulis data berjalan ke database
**`hmif_uji`** di endpoint Neon yang sama, dengan bucket **`hmif-uji-private`/`hmif-uji-public`**, lewat
berkas `.env.test` (di-gitignore oleh `.env.*`). `.env.test` berisi `DATABASE_URL`/`DIRECT_URL` ke
`hmif_uji`, `STORAGE_DRIVER=s3`, `AWS_*`, dan nama bucket uji.

**Memakainya:** awali perintah dengan `npm run uji --` (dan jalankan dengan Node 22).

```bash
npm run uji -- npm run db:reset          # bangun ulang schema dari migrasi
npm run uji -- npm run seed:e2e-auth     # akun uji e2e (app_user + kredensial)
npm run uji -- npm run seed:akun-departemen
npm run uji -- npm run db:test           # test SQL + RLS
npm run uji -- npm run test:e2e -- --workers=1
npm run uji -- npm run dev               # dev server yang memakai DB uji
```

Skrip repo, tes e2e, dan Next.js mendahulukan `process.env` di atas `.env.local`, jadi nilai `.env.test`
yang dipakai. Sebelum `test:e2e`, matikan dev server lain: Playwright memakai ulang server yang sudah
hidup. Di mode dev, halaman pertama butuh ±12 detik untuk dikompilasi; panaskan server dulu sebelum suite
e2e supaya test pertama tidak gagal karena batas waktu.

**Pengaman produksi** (`scripts/jaga-produksi.ts`): `db:reset`, `db:test`, `seed:*`, dan `test:e2e`
berhenti dengan pesan "DITOLAK" bila `DATABASE_URL`/`DIRECT_URL` menunjuk database `neondb` di endpoint
produksi (atau proyek Supabase lama). `npm run uji` juga menolak bila `.env.test` masih berisi placeholder
`ISI_`, menunjuk produksi, atau memakai bucket produksi. `db:migrate` tetap boleh ke produksi, tetapi hanya
setelah migrasinya lulus di DB uji.

**Unit test (`npm run verify`)** yang menyentuh database/storage sungguhan (`session`, `audit-context`,
`storage adapter`) memuat `.env.test` lewat `lib/testing/env-uji.ts`, bukan `.env.local` — sejak
2026-12-07 `.env.local` menunjuk Neon produksi. Bila nilai yang termuat tetap menunjuk produksi, kredensial
dibuang dan test tersebut dilewati. Cadangan env Supabase lama ada di `.env.local.supabase` (sumber
`scripts/neon-salin-data.ts`/`neon-salin-storage.ts`).
