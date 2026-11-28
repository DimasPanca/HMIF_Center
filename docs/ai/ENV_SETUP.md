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

## 1. Supabase

Project MVP: **`hmif-center-dev`** · region **Southeast Asia (Singapore)** `ap-southeast-1`.

### 1.1 URL dan API key

Dashboard Supabase → **Project Settings → API Keys**

| Variable | Diambil dari | Catatan |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | Bentuknya `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Publishable key** | Boleh terekspos ke browser |
| `SUPABASE_SECRET_KEY` | **Secret key** | **RAHASIA.** Melewati seluruh RLS |
| `GEMINI_API_KEY` | Google AI Studio → API key | **RAHASIA.** Untuk Dhana (ADR-060); server saja, tanpa awalan `NEXT_PUBLIC_`. Kosong = Dhana menjawab "belum dikonfigurasi". |
| `GEMINI_MODEL` | — | Opsional, bawaan `gemini-2.5-flash`. |
| `GROQ_API_KEY` | console.groq.com → API Keys (`gsk_…`) | **RAHASIA.** Cadangan pertama Dhana bila Gemini gagal (ADR-063). Model: `GROQ_MODEL`, bawaan `openai/gpt-oss-120b`. |
| `OPENROUTER_API_KEY` | openrouter.ai → Keys (`sk-or-…`) | **RAHASIA.** Cadangan kedua Dhana. Model: `OPENROUTER_MODEL`, bawaan `openai/gpt-4o-mini` (memakai saldo OpenRouter). |

> **Format kunci baru.** Project Supabase yang dibuat sejak 2025 menerbitkan kunci berformat
> `sb_publishable_...` dan `sb_secret_...`, menggantikan anon/service_role JWT lama yang diawali `eyJ...`.
> Nama variable-nya sengaja dipertahankan sesuai SYSTEM_DESIGN §20.1 agar tidak ada perubahan kode;
> yang berubah hanya bentuk nilainya. Keduanya diterima `@supabase/supabase-js`.

**Peran kunci — jangan tertukar:**

| Kunci | Menghormati RLS? | Boleh di browser? | Dipakai untuk |
|---|:---:|:---:|---|
| Publishable | Ya | Ya | Auth, Realtime, Storage dari sisi klien |
| Secret | **Tidak** | **Tidak pernah** | Operasi server yang memang harus melewati RLS: seed, backup, cron |

Memakai secret key untuk operasi yang seharusnya lewat RLS adalah pelanggaran AGENT_RULES §4 no.3.

### 1.2 Connection string database

Dashboard Supabase → **Project Settings → Database → Connection string**

Dibutuhkan **dua** nilai berbeda. Menyamakannya membuat migrasi gagal dengan cara yang membingungkan.

| Variable | Mode | Port | Dipakai |
|---|---|:---:|---|
| `DATABASE_URL` | Transaction pooler | **6543** | Runtime aplikasi — banyak koneksi pendek dari serverless |
| `DIRECT_URL` | Session pooler / koneksi langsung | **5432** | Migrasi, `prisma db pull`, skrip administratif |

Bentuknya:

```
# DATABASE_URL — transaction pooler
postgresql://postgres.<project-ref>:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres

# DIRECT_URL — session pooler
postgresql://postgres.<project-ref>:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
```

**`<PASSWORD>`** adalah database password yang diketik saat project dibuat — **bukan** API key.
Bila lupa: **Project Settings → Database → Reset database password**. Mereset akan memutus koneksi yang sedang berjalan.

Bila password memuat karakter khusus (`@ : / ? # & %`), lakukan URL-encode. Contoh: `p@ss:1` → `p%40ss%3A1`.

### 1.3 Extension database

Ketiga extension ini **wajib** dan diaktifkan lewat SQL Editor sebelum migrasi pertama.
Tanpa `btree_gist`, seluruh sistem anti-bentrok proker gagal (INV-09).

```sql
create schema if not exists extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists btree_gist  with schema extensions;
create extension if not exists pg_trgm     with schema extensions;
```

Schema `extensions`, bukan `public` — lihat [ADR-020](../adr/ADR-020-schema-extension.md).

Verifikasi:

```sql
select extname from pg_extension order by extname;
```

### 1.4 Bucket storage

Dashboard Supabase → **Storage → New bucket**

| Bucket | Public? | Isi |
|---|:---:|---|
| `private` | **Tidak** | Seluruh turunan nota (master, preview, thumbnail), TTD, dokumen, template, backup |
| `public` | Ya | Hanya logo, stempel, dan avatar |

> **Turunan nota semuanya privat** — lihat [ADR-011](../adr/ADR-011-privasi-turunan-nota.md).
> Ini menyimpang dari SYSTEM_DESIGN §12.2 yang menaruh preview/thumb di bucket publik.
> Preview dan thumbnail disajikan lewat signed URL berumur 5 menit, bukan URL publik.

---

## 2. Aplikasi

| Variable | Nilai | Cara mendapatkan |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` saat pengembangan | Di produksi: URL deployment Vercel |
| `SCHEMA_VERSION` | `1` | Dinaikkan manual saat skema berubah tidak kompatibel. Ditulis ke `manifest.json` backup sebagai `versiSkema`; restore menolak bundel ber-versi lain (T-110/T-112) |
| `BACKUP_BATAS_VOLUME_MB` | `45` (opsional) | Batas isi satu volume `files/storage-archive*.zip`. Harus di bawah batas unggah objek Supabase Storage (50 MB paket gratis) |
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
Selama `false`, `GDRIVE_SERVICE_ACCOUNT_JSON` dan `GDRIVE_BACKUP_FOLDER_ID` boleh kosong dan backup tetap tersimpan di Supabase Storage.

---

## 5. Daftar periksa

Sebelum menjalankan migrasi pertama:

- [ ] `.env.local` ada dan **tidak** muncul di `git status`
- [ ] `npx tsx scripts/check-env.ts` melaporkan **LULUS**
- [ ] `DATABASE_URL` dan `DIRECT_URL` **berbeda** (port 6543 vs 5432)
- [ ] Tiga extension terpasang, terverifikasi lewat `select extname from pg_extension`
- [ ] Bucket `private` benar-benar tidak publik — coba buka URL objeknya tanpa token, harus ditolak
- [ ] `SUPABASE_SECRET_KEY` tidak pernah muncul di berkas ber-`"use client"`

## 6. Bila kredensial bocor

1. Dashboard Supabase → **API Keys → Roll** untuk kunci yang bocor.
2. **Database → Reset database password**, lalu perbarui `DATABASE_URL` dan `DIRECT_URL`.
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
| `DATABASE_URL` | transaction pooler, port **6543**. Password wajib URL-encoded (`@` menjadi `%40`) |
| `DIRECT_URL` | session pooler, port **5432**. Dipakai skrip admin, bukan runtime |
| `NEXT_PUBLIC_SUPABASE_URL` | boleh publik |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | boleh publik ([ADR-018](../adr/ADR-018-penamaan-kunci-supabase.md)) |
| `SUPABASE_SECRET_KEY` | **jangan pernah** diberi awalan `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_APP_URL` | URL deployment, tanpa garis miring di akhir |
| `CRON_SECRET` | nilai sama dengan yang dipakai penjadwal |
| `SCHEMA_VERSION`, `MAX_UPLOAD_BYTES`, `STORAGE_*` | sesuai `.env.example` |

`PDF_ENABLED` dan `GDRIVE_ENABLED` tetap `false` sampai fase yang bersangkutan.

### Yang tidak perlu

- **`vercel.json` belum diperlukan.** Next.js App Router terdeteksi otomatis.
  Berkas itu baru dibutuhkan saat endpoint `/api/cron/harian` ada, untuk
  mendaftarkan Vercel Cron ([ADR-009](../adr/ADR-009-strategi-cron.md)).
- **Migrasi tidak dijalankan Vercel.** `npm run db:migrate` dijalankan manual
  dari mesin pengembang lewat `DIRECT_URL`. Menjalankannya saat build akan
  membuat dua deployment bersamaan saling menimpa state migrasi.

### Node

`engines.node` disetel `>=20`. Vercel memakai versi Node terbaru yang
didukungnya selama itu memenuhi syarat tersebut.

---

## 8. Konsekuensi RLS bagi sisi antarmuka

Ditetapkan migrasi `015b` dan `015c`. **Perlu diketahui siapa pun yang
menggarap halaman**, karena gejalanya bukan error melainkan halaman kosong.

1. **Role `anon` tidak memperoleh hak apa pun.** Sebelum pengguna login,
   Supabase client memakai role `anon`. Setiap query ke tabel `public` akan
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

Sejak 2026-11-03 proyek Supabase di `.env.local` (`szashcqawyhpvlvdtskq`) berisi **data aktual**. Semua
pengujian yang menulis data berjalan ke proyek terpisah **"Testing"** (`qkveiekmmfyaqtotlmmb`, region
ap-southeast-2) lewat berkas `.env.test` (di-gitignore oleh `.env.*`).

**Mengisi `.env.test`** (sekali saja; berkasnya sudah dibuat dari `.env.local` dengan kunci Supabase/DB
diarahkan ke proyek Testing):

1. `DATABASE_URL` dan `DIRECT_URL`: dari dashboard proyek Testing > **Connect**, salin *Transaction pooler*
   (port 6543) dan *Session pooler* (port 5432). Ganti `ISI_PASSWORD_DB` dengan password database proyek
   Testing. Bila host di dashboard berbeda dari isian awal, pakai host dari dashboard.
2. `SUPABASE_SECRET_KEY`: Project Settings > **API Keys** > Secret keys (`sb_secret_...`).

**Memakainya:** awali perintah dengan `npm run uji --`.

```bash
npm run uji -- npm run db:reset          # bangun ulang schema dari migrasi
npm run uji -- npm run seed:e2e-auth     # akun uji e2e
npm run uji -- npm run db:test           # test SQL + RLS
npm run uji -- npm run test:e2e -- --workers=1
npm run uji -- npm run dev               # dev server yang memakai DB uji
```

Skrip repo, tes e2e, dan Next.js mendahulukan `process.env` di atas `.env.local`, jadi nilai `.env.test`
yang dipakai. Sebelum `test:e2e`, matikan dev server lain: Playwright memakai ulang server yang sudah
hidup, dan server itu memuat `.env.local`.

**Pengaman produksi** (`scripts/jaga-produksi.ts`): `db:reset`, `db:test`, `seed:e2e-auth`,
`seed:e2e-proker`, `seed:demo`, dan `test:e2e` berhenti dengan pesan "DITOLAK" bila targetnya proyek
produksi. `npm run uji` juga menolak bila `.env.test` masih berisi placeholder `ISI_` atau menunjuk
produksi. `db:migrate` tetap boleh ke produksi, tetapi hanya setelah migrasinya lulus di DB uji.
