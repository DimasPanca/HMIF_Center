# Info Lomba dari Instagram Graph API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Server HMIF Center mengambil postingan akun Instagram sumber lewat Business Discovery resmi, mengantrekannya secara persisten, mengekstrak data lomba (caption dulu, visi bila perlu), mendeduplikasi bertingkat, dan menyimpannya sebagai kandidat AI yang disetujui pengurus.

**Architecture:** Modul murni di `lib/ig/` (konfigurasi, klien Graph, dedup, ekstraksi) diuji tanpa jaringan; `lib/ig/antrean.ts` memegang semua SQL antrean (kunci, klaim `SKIP LOCKED`, checkpoint); `lib/ig/jalan.ts` merangkai keduanya dengan dependensi yang bisa disuntik. Pemicu: radar cron harian, endpoint `CRON_SECRET` untuk penjadwal luar, dan tombol di panel Lomba (RBAC `bolehRadarLomba`).

**Tech Stack:** Next.js 15 App Router, TypeScript, Zod v4, Prisma raw SQL (Neon Postgres), Vitest, Playwright, rantai AI Dhana (`tanyaAi`). Tanpa dependency baru.

**Spec:** `docs/superpowers/specs/2026-12-10-ig-graph-lomba-design.md`

## Global Constraints

- Node 22: `export PATH="/c/Users/Dimas Panca Pamungka/AppData/Local/Programs/node-v22.23.2-win-x64:$PATH"`; cwd `app/`.
- Tes DB hanya `hmif_uji`: `npm run uji -- npx vitest run <path>`; e2e `npm run uji -- npx playwright test <spec> --project=desktop`. Jangan pernah ke `neondb` produksi.
- Setelah typecheck/dev/e2e/verify: `git checkout -- tsconfig.json`.
- `npm run verify` hijau sebelum setiap commit; satu task = satu commit; stage file spesifik (tanpa `git add -A`); tanpa atribusi Claude di pesan commit.
- Tanpa dependency baru. Respons API `sukses/gagal`; mutasi pengurus lewat `withAuditContext`; satu skema Zod untuk form + server.
- Teks UI bahasa Indonesia sederhana. Token, app secret, `appsecret_proof` tidak pernah masuk log, respons, atau klien.
- Angka bawaan (spec §5.1): `IG_MAKS_AKUN` 10 (1–30), `IG_POS_PERTAMA` 100 (10–200), `IG_POS_BERKALA` 25 (5–100), `IG_MAKS_AI_PER_JALAN` 30 (1–200), `IG_MAKS_DETIK_CRON` 150 (30–270), `IG_MAKS_DETIK_TOMBOL` 240 (30–280), `IG_AMBANG_KEYAKINAN` 0.7 (0–1), `IG_AMBANG_KUOTA_META` 80 (10–95), `IG_JADWAL` `0 1 * * *`, `META_GRAPH_API_VERSION` `v27.0`.
- Batas tetap: umur postingan maks. 45 hari, percobaan maks. 3, klaim basi 10 menit, kunci basi 10 menit, retensi antrean 90 hari, halaman Graph 25 postingan, batas waktu permintaan 30 detik.
- Migrasi idempoten dari kosong; nomor berikutnya `069`. Migrasi produksi hanya dengan izin pemilik.

## Review Focus

1. Fungsi Vercel terpotong saat sebuah postingan `DIPROSES` → jalan berikutnya mengembalikannya ke `ANTRE` dan memprosesnya (tes di Task 7).
2. Cron dan tombol berjalan bersamaan → hanya satu memegang kunci; yang lain mendapat `{ dilewati: 'SEDANG_BERJALAN' }` (Task 7).
3. Caption sama dengan huruf gaya Unicode / emoji / tagar berbeda → hash sama, menjadi `REPOST` tanpa AI (Task 5).
4. Token mati (galat 190) di tengah pengambilan → token ditandai rusak, tahap proses antrean tetap berjalan (Task 8).
5. `media_url` kedaluwarsa (403) saat visi → hasil caption dipakai, `pakai_visi` = true, tidak ada crash (Task 8).

---

### Task 1: Migrasi 069 — kolom lomba baru dan tabel `ig_*`

**Files:**
- Create: `supabase/migrations/069_ig_graph_lomba.sql`
- Test: `lib/ig/__tests__/migrasi-db.test.ts`

**Interfaces:**
- Produces: kolom `lomba.{buka_daftar DATE, pelaksanaan DATE, pelaksanaan_teks, biaya, hadiah, format, lokasi, sasaran, tema, tautan_panduan, edisi}`; tabel `ig_akun_sumber`, `ig_antrean`, `ig_status` (satu baris `id = 1`), `ig_pemakaian_harian` dengan kolom persis seperti spec §5.2.

- [ ] **Step 1: Tulis tes DB yang gagal** — `migrasi-db.test.ts` (pola `lib/rapat/__tests__/hasil-db.test.ts`, `muatEnvUji`, `describe.skipIf(!adaDb)`):
  - `information_schema.columns` untuk `lomba` memuat 11 kolom baru.
  - `INSERT INTO lomba (..., format) VALUES (..., 'DARING')` ditolak CHECK; `'HIBRIDA'` diterima (bersihkan setelahnya).
  - `SELECT count(*) FROM ig_status` = 1; `ig_akun_sumber` memuat `infolomba` dan `csrelatedcompetitions` aktif.
  - `ig_antrean.status` menolak `'ASAL'`; `kode` adalah PRIMARY KEY.
  - `relrowsecurity` true untuk keempat tabel `ig_*`; `has_table_privilege('authenticated', 'ig_antrean', 'SELECT')` false.
- [ ] **Step 2: Jalankan** `npm run uji -- npx vitest run lib/ig/__tests__/migrasi-db.test.ts` — Expected: FAIL (kolom/tabel belum ada).
- [ ] **Step 3: Tulis migrasi** — `ALTER TABLE lomba ADD COLUMN IF NOT EXISTS …` dengan CHECK panjang dari spec §5.2 (`format IN ('ONLINE','OFFLINE','HIBRIDA')`, `tautan_panduan ~ '^https?://'`); `CREATE TABLE IF NOT EXISTS` untuk keempat tabel; indeks `ig_antrean (status, waktu_pos)` dan `(hash_caption)`; `INSERT … ON CONFLICT DO NOTHING` untuk `ig_status (id) VALUES (1)` dan dua akun awal; blok RLS + `REVOKE ALL … FROM anon, authenticated` seperti `068_rapat_daring.sql:100-110`; trigger `fn_audit` untuk `ig_akun_sumber`.
- [ ] **Step 4: Terapkan ke uji dan jalankan tes** — `npm run uji -- npm run db:migrate` lalu tes Step 2. Expected: PASS. Jalankan migrasi kedua kali — Expected: tanpa galat (idempoten).
- [ ] **Step 5: Commit** — `git add supabase/migrations/069_ig_graph_lomba.sql lib/ig/__tests__/migrasi-db.test.ts && git commit -m "IG Graph 1/10: migrasi 069 kolom lomba & antrean Instagram"`

### Task 2: Kolom lomba baru di skema, layanan, form, dan pembaca poster

**Files:**
- Modify: `lib/departemen/lomba.ts` (SkemaLomba, `Lomba`, `daftarLomba`, `simpanLomba`)
- Modify: `components/departemen/PanelLomba.tsx` (bagian "Detail" berlipat di form + kartu)
- Modify: `lib/dhana/agent/aksi/lomba.ts` (salinan skema ikut kolom baru)
- Test: `lib/departemen/__tests__/lomba-skema.test.ts` (buat bila belum ada), `e2e/lomba-ekstrak.spec.ts` (perluas)

**Interfaces:**
- Produces: `SkemaLomba` menerima `buka_daftar`, `pelaksanaan` (`YYYY-MM-DD` atau `''` → `null`), `pelaksanaan_teks`, `biaya`, `hadiah`, `lokasi`, `sasaran`, `tema`, `edisi` (teks dengan batas panjang migrasi), `format` (`'ONLINE'|'OFFLINE'|'HIBRIDA'|''` → `null`), `tautan_panduan` (`''` atau URL lolos `periksaUrl`). `Lomba` memuat kolom yang sama (`string | null`).

- [ ] **Step 1: Tes skema gagal** — `SkemaLomba.parse({...minimal, format: 'HIBRIDA', biaya: 'Gratis', buka_daftar: '2026-12-01'})` mengembalikan nilai itu; `format: 'DARING'` gagal; `buka_daftar: ''` → `null`; tes aksi `lomba.buat` yang sudah ada (cari `lomba.buat` di `lib/dhana/**/__tests__`) diperluas: body aksi `lomba.buat` dengan `hadiah` lolos skema server.
- [ ] **Step 2: Jalankan** `npx vitest run lib/departemen lib/dhana/agent` — Expected: FAIL.
- [ ] **Step 3: Implementasi** — perluas skema & SQL `INSERT/UPDATE/SELECT`; `tautan_panduan` diperiksa `periksaUrl` seperti `tautan`; form: bagian "Detail lomba" (`<details>`) dengan input untuk kolom baru, pilihan format; kartu menampilkan baris detail yang terisi saja.
- [ ] **Step 4: Perluas e2e** `lomba-ekstrak.spec.ts`: isi Biaya "Gratis" & Format "Hibrida", simpan, muat ulang, kartu menampilkan "Gratis" dan "Hibrida". Run `npm run uji -- npx playwright test e2e/lomba-ekstrak.spec.ts --project=desktop` — Expected: PASS. Unit Step 2 — Expected: PASS.
- [ ] **Step 5: Commit** — `"IG Graph 2/10: kolom detail lomba di form dan layanan"`

### Task 3: Konfigurasi `konfigIg`

**Files:**
- Create: `lib/ig/konfig.ts`
- Test: `lib/ig/__tests__/konfig.test.ts`

**Interfaces:**
- Produces: `konfigIg(env?: Record<string, string | undefined>): KonfigIg` dengan `KonfigIg = { versi: string; igId: string | null; token: string | null; appId: string | null; appSecret: string | null; maksAkun; posPertama; posBerkala; maksAi; detikCron; detikTombol; ambangKeyakinan; ambangKuota: number; jadwal: string }`; `igSiap(k: KonfigIg): boolean` (token + igId ada); `jadwalBerikutnya(jadwal: string, dari: Date): Date | null` (hanya mendukung bentuk `m h * * *`; selain itu `null`).

- [ ] **Step 1: Tes gagal** — bawaan persis Global Constraints saat env kosong; `IG_MAKS_AI_PER_JALAN='50'` → 50; `'0'`, `'999'`, `'abc'` → bawaan 30; `IG_AMBANG_KEYAKINAN='0.5'` → 0.5; `jadwalBerikutnya('0 1 * * *', new Date('2026-12-10T02:00:00Z'))` → `2026-12-11T01:00:00Z`; `jadwalBerikutnya('*/5 * * * *', …)` → `null`.
- [ ] **Step 2: Jalankan** `npx vitest run lib/ig/__tests__/konfig.test.ts` — Expected: FAIL (modul tidak ada).
- [ ] **Step 3: Implementasi** dengan Zod `z.coerce.number().int().min().max().catch(bawaan)` per kunci.
- [ ] **Step 4: Jalankan** — Expected: PASS. Tambah kunci baru ke `docs/ai/ENV_SETUP.md` dan `scripts/check-env.ts` sebagai opsional.
- [ ] **Step 5: Commit** — `"IG Graph 3/10: konfigurasi impor Instagram"`

### Task 4: Klien Graph API

**Files:**
- Create: `lib/ig/graph.ts`
- Test: `lib/ig/__tests__/graph.test.ts`

**Interfaces:**
- Consumes: `KonfigIg` (Task 3).
- Produces:
  - `buktiRahasia(token: string, secret: string): string` — HMAC-SHA256 hex.
  - `fieldsDiscovery(username: string, batas: number, setelah?: string): string` — persis `business_discovery.username(U){username,media_count,media.limit(N)[.after(C)]{id,caption,media_type,media_url,permalink,timestamp,children{media_type,media_url}}}`.
  - `kodeDariPermalink(url: string): string | null` — `/p/`, `/reel/`, `/tv/`.
  - `uraiPakai(h: Headers): { persen: number; pulihMenit: number | null; mentah: Record<string, unknown> }` — maksimum dari `call_count`/`total_cputime`/`total_time` di `X-App-Usage` dan setiap entri `X-Business-Use-Case-Usage`.
  - `golongGalat(code: number, subcode?: number): 'BATAS' | 'TOKEN' | 'AKUN' | 'SEMENTARA' | 'LAIN'` — 4/17/32/613/80001/80002 → BATAS; 190 → TOKEN; 100/110 → AKUN; 1/2 → SEMENTARA.
  - `type PosGraph = { mediaId: string; kode: string; permalink: string; waktu: string; caption: string; jenis: 'IMAGE'|'VIDEO'|'CAROUSEL_ALBUM'; gambar: string[] }` (`gambar` ≤ 3: `media_url` IMAGE, atau anak IMAGE carousel; VIDEO → `[]`).
  - `ambilHalaman(k: KonfigIg, username: string, batas: number, setelah: string | undefined, f?: typeof fetch): Promise<{ ok: true; pos: PosGraph[]; setelah: string | null; pakai: PakaiMeta } | { ok: false; golongan: GolonganGalat; pesan: string; pakai: PakaiMeta | null }>` — `GET https://graph.facebook.com/{versi}/{igId}?fields=…&access_token=…[&appsecret_proof=…]`, `AbortSignal.timeout(30_000)`, coba ulang 1× hanya untuk jaringan/5xx/SEMENTARA dengan jeda 2000–4000 ms acak (jeda disuntik lewat parameter opsional `tidur` agar tes cepat).
  - `periksaToken(k: KonfigIg, f?): Promise<{ sah: boolean; berlakuSampai: Date | null; aksesDataSampai: Date | null; galat: string | null } | null>` — `null` bila `appId/appSecret` kosong; `access_token={appId}|{appSecret}`; `expires_at = 0` → `berlakuSampai: null` (tak kedaluwarsa).
  - `pesan` galat tidak pernah memuat token: `samarkan(teks, k)` mengganti token/secret/proof dengan `***`.

- [ ] **Step 1: Tes gagal** — fixture jawaban nyata (IMAGE, CAROUSEL dengan 2 anak, VIDEO tanpa `media_url`, `paging.cursors.after`); `buktiRahasia('abc','rahasia')` sama dengan `createHmac` acuan; header `X-App-Usage: {"call_count":85,"total_cputime":10,"total_time":12}` → `persen` 85; BUC `{"123":[{"call_count":20,"estimated_time_to_regain_access":15}]}` → `pulihMenit` 15; jawaban galat `{"error":{"code":4}}` → `{ ok:false, golongan:'BATAS' }` dan `fetch` dipanggil **sekali**; 500 lalu 200 → ok dan `fetch` dua kali; galat 190 dengan pesan yang memuat token → `pesan` tidak memuat token; URL yang dipanggil memuat `appsecret_proof` hanya bila secret ada.
- [ ] **Step 2: Jalankan** `npx vitest run lib/ig/__tests__/graph.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementasi** sesuai Interfaces.
- [ ] **Step 4: Jalankan** — Expected: PASS.
- [ ] **Step 5: Commit** — `"IG Graph 4/10: klien Business Discovery, kuota, dan pemeriksaan token"`

### Task 5: Normalisasi dan deduplikasi

**Files:**
- Create: `lib/ig/dedup.ts`
- Test: `lib/ig/__tests__/dedup.test.ts`

**Interfaces:**
- Produces:
  - `normalCaption(s: string): string` (pakai `teksPolos`, huruf kecil, buang emoji, `#tagar`, `@mention`, URL, spasi ganda); `hashCaption(s): string` (SHA-256 hex dari `normalCaption`).
  - `namaInti(nama: string): string`; `edisiDari(...teks: string[]): string | null` (tahun 2020–2039, "ke-N", "Nth", angka Romawi I–XX setelah nama).
  - `mirip(a: string, b: string): number` — Jaccard trigram karakter, 0–1.
  - `type LombaAda = { id: string; nama: string; penyelenggara: string; edisi: string | null; buka_daftar: string | null; tenggat: string | null; status: string; kosong: string[] }`.
  - `putuskan(calon: CalonLomba, ada: LombaAda[]): { hasil: 'LOMBA_BARU' } | { hasil: 'PERPANJANG' | 'DIPERBARUI' | 'REPOST'; lombaId: string; isi: string[] }` — tabel spec §6.3 persis (ambang 0,85 / 0,7+0,7; edisi beda → baru; periode tak bertumpang dan berjarak > 120 hari → baru; tenggat lebih lambat → PERPANJANG; kolom kosong terisi → DIPERBARUI dengan `isi` = nama kolom; selain itu REPOST). `CalonLomba` didefinisikan di Task 6 Interfaces; definisikan di sini dan ekspor.

- [ ] **Step 1: Tes gagal** — `hashCaption('𝗟𝗼𝗺𝗯𝗮 UI/UX 🔥 #lomba @infolomba')` = `hashCaption('lomba ui/ux')`; `namaInti('National Business Plan Competition 2026')` = `namaInti('Business Plan Competition')`; `edisiDari('Gemastik ke-19')` = `'19'`, `edisiDari('ICPC 2027')` = `'2027'`; `mirip('gemastik','gemastik')` = 1; tabel keputusan: 6 kasus dari §6.3 (edisi 2025 vs 2026 → LOMBA_BARU; tenggat 2026-12-20 vs 2026-12-10 → PERPANJANG; lama `biaya` kosong, calon "Gratis" → DIPERBARUI `['biaya']`; sama persis → REPOST; nama berbeda jauh → LOMBA_BARU; buka_daftar berjarak 200 hari → LOMBA_BARU); lomba `DITOLAK` diabaikan.
- [ ] **Step 2: Jalankan** `npx vitest run lib/ig/__tests__/dedup.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan** — Expected: PASS.
- [ ] **Step 5: Commit** — `"IG Graph 5/10: hash caption, kunci lomba, dan keputusan duplikat"`

### Task 6: Ekstraksi caption-dulu + visi

**Files:**
- Modify: `lib/radar/urai-ekstrak.ts` (instruksi + `DrafLomba` + `rapikanDraf` kolom baru dan `keyakinan`)
- Create: `lib/ig/ekstrak.ts`
- Modify: `lib/dhana/penyedia-palsu.ts` (jawaban palsu memuat kolom baru)
- Test: `lib/ig/__tests__/ekstrak.test.ts`, perluas `lib/radar/__tests__/urai-ekstrak.test.ts`

**Interfaces:**
- Consumes: `KonfigIg` (3), `CalonLomba` (5), `ambilAman` (`lib/radar/ekstrak-lomba.ts`), `tanyaAi`.
- Produces:
  - `DrafLomba` + `buka_daftar, pelaksanaan, pelaksanaan_teks, biaya, hadiah, format, lokasi, sasaran, tema, tautan_panduan, edisi: string` (`''` bila tak ada) + `keyakinan: number` (0–1, bawaan 0.5 bila tak ada/tidak sah). Instruksi AI meminta kunci-kunci itu dan menegaskan "kosongkan bila tidak tertulis".
  - `perluVisi(d: DrafLomba | null, ambang: number): boolean` — `d` null, atau nama/tenggat/tautan/penyelenggara kosong, atau `keyakinan < ambang`.
  - `gabungDraf(caption: DrafLomba | null, poster: DrafLomba | null): DrafLomba | null` — isian caption dipertahankan, kosong diisi poster; bila nama/tenggat/tautan keduanya terisi dan berbeda → `keyakinan = min(…) - 0.2` (≥ 0) dan `catatan` memuat "Caption dan poster berbeda: <kolom>".
  - `ekstrakPos(p: { akun: string; waktu: string; caption: string; gambar: string[] }, hariIni: string, o: { sisaAi: number; ambang: number; rantai?: readonly Penyedia[]; ambil?: FetchLike }): Promise<{ hasil: 'LOMBA'; draf: DrafLomba; jenis: JenisLomba; panggilanAi: number; pakaiVisi: boolean } | { hasil: 'BUKAN_LOMBA' | 'GAGAL_AI'; panggilanAi: number; pakaiVisi: boolean }>` — kata kunci (pakai `KATA_LOMBA` yang diekspor dari `impor-ig.ts`), AI caption, visi maks. 2 slide bila `perluVisi` dan `sisaAi` cukup, `untukMahasiswa`.

- [ ] **Step 1: Tes gagal** — dengan rantai palsu (pola `lib/radar/__tests__` yang ada): caption tanpa kata kunci → `BUKAN_LOMBA`, `panggilanAi` 0; caption lengkap keyakinan 0.9 → visi tidak dipanggil; caption tanpa tenggat + gambar → visi dipanggil sekali dan tenggat terisi dari poster; `ambil` mengembalikan 403 → hasil caption, `pakaiVisi` true; `sisaAi: 1` → visi tidak dipanggil; `rapikanDraf` dengan `format: 'online'` → `'ONLINE'`, `format: 'zoom'` → `''`, `keyakinan: 3` → 0.5.
- [ ] **Step 2: Jalankan** `npx vitest run lib/ig/__tests__/ekstrak.test.ts lib/radar` — Expected: FAIL.
- [ ] **Step 3: Implementasi**; pastikan `ekstrakLomba` (ADR-082) tetap lulus tesnya dan form "Baca dari poster" ikut mengisi kolom baru di `PanelLomba` (pemetaan draf → form).
- [ ] **Step 4: Jalankan** `npx vitest run lib/ig lib/radar lib/dhana` — Expected: PASS.
- [ ] **Step 5: Commit** — `"IG Graph 6/10: ekstraksi caption-dulu dengan visi berdasarkan keyakinan"`

### Task 7: Repositori antrean (SQL)

**Files:**
- Create: `lib/ig/antrean.ts`
- Test: `lib/ig/__tests__/antrean-db.test.ts`

**Interfaces:**
- Consumes: tabel Task 1, `PosGraph` (4).
- Produces (semua memakai `db`/`withServiceContext`):
  - `ambilKunci(): Promise<boolean>`; `lepasKunci(ringkas: RingkasJalan): Promise<void>`.
  - `akunAktif(maks: number): Promise<AkunSumber[]>` (`{ username; kursorBaru: Date | null; pertamaSelesai: boolean }`).
  - `sisipkanPos(akun: string, pos: PosGraph[]): Promise<number>` — `ON CONFLICT (kode) DO NOTHING`, isi `hash_caption`; lalu `UPDATE ig_akun_sumber SET kursor_baru = greatest(…)`.
  - `tandaiAkun(username, { ok: true; pertamaSelesai?: boolean } | { ok: false; galat: string })`.
  - `pulihkanBasi(): Promise<number>` — `DIPROSES` dengan `diklaim_pada < now() - 10 min` → `ANTRE`.
  - `kedaluwarsakan(hariIni: string): Promise<number>` — `ANTRE` dengan `waktu_pos` > 45 hari → `KEDALUWARSA`, caption/media dikosongkan.
  - `klaimBerikut(terbaruDulu: boolean): Promise<PosAntre | null>` — `FOR UPDATE SKIP LOCKED`, `percobaan += 1`.
  - `selesaikan(kode, hasil: HasilPos, lombaId: string | null, pakaiVisi: boolean)`; `gagalkan(kode, galat: string)` — `ANTRE` lagi bila `percobaan < 3`, selain itu `GAGAL`.
  - `cobaLagi(kode)`; `hitungAntrean(): Promise<{ antre; diproses; gagal; selesai7: Record<HasilPos, number> }>`.
  - `catatPemakaian(tanggal, d: Partial<{ meta; gagalMeta; ai; visi; gagalAi }>)`; `simpanStatusToken(...)`, `simpanPakaiMeta(...)`, `setJeda(sampai: Date)`; `bacaStatus()`.
  - `bersihkanLama(): Promise<number>` — selesai/gagal/kedaluwarsa > 90 hari.
  - `kembarHash(hash): Promise<{ lombaId: string | null } | null>` — postingan `SELESAI` dengan hash sama.

- [ ] **Step 1: Tes DB gagal** — `ambilKunci()` dua kali berurutan → `true`, `false`; setelah `berjalan_sejak` dimundurkan 11 menit → `true`; `sisipkanPos` dua kali dengan kode sama → 1 baris, `kursor_baru` = waktu terbaru; dua `klaimBerikut` bersamaan (`Promise.all`) → dua kode berbeda; baris `DIPROSES` dengan `diklaim_pada` 11 menit lalu → `pulihkanBasi()` = 1 dan bisa diklaim lagi; `gagalkan` 3× → status `GAGAL`; `kedaluwarsakan` untuk postingan 46 hari → `KEDALUWARSA` dan `caption = ''`; `bersihkanLama` menghapus baris 91 hari; setiap tes membersihkan barisnya (awalan kode `UJI_`).
- [ ] **Step 2: Jalankan** `npm run uji -- npx vitest run lib/ig/__tests__/antrean-db.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan** — Expected: PASS.
- [ ] **Step 5: Commit** — `"IG Graph 7/10: antrean persisten dengan kunci, klaim, dan checkpoint"`

### Task 8: Orkestrasi satu jalan

**Files:**
- Create: `lib/ig/jalan.ts`
- Modify: `lib/radar/impor-ig.ts` (ekspor `KATA_LOMBA`; simpan lomba memakai fungsi bersama `simpanKandidat` di `lib/ig/simpan.ts`)
- Create: `lib/ig/simpan.ts`
- Test: `lib/ig/__tests__/jalan.test.ts` (deps palsu), `lib/ig/__tests__/jalan-db.test.ts`

**Interfaces:**
- Consumes: Tasks 3–7.
- Produces:
  - `simpanKandidat(tx, periodeId, keputusan, draf, sumber: { akun; permalink; kode }): Promise<string | null>` — LOMBA_BARU → INSERT `KANDIDAT_AI` dengan kolom baru, `validasi` memuat `asal`, `pos_ig`, `keyakinan`; PERPANJANG → UPDATE tenggat + `validasi.riwayat` (+ `perlu_cek_ulang: true` bila TERVERIFIKASI); DIPERBARUI → isi hanya kolom di `isi`; REPOST → tidak ada perubahan. Mengembalikan `lombaId`.
  - `jalankanImporIg(o: { pemicu: 'cron' | 'tombol' | 'penjadwal'; batasDetik?: number }, deps?: Partial<DepsJalan>): Promise<RingkasJalan>` — urutan spec §5.3 langkah 1–6. `RingkasJalan = { dilewati?: 'SEDANG_BERJALAN' | 'BELUM_DISIAPKAN' | 'TANPA_PERIODE'; akun: Array<{ username; diambil; masuk; galat? }>; diproses: Record<HasilPos | 'GAGAL', number>; ai: number; visi: number; pakaiMeta: number | null; jeda: string | null; durasiMs: number }`.
  - `DepsJalan` = `{ konfig: KonfigIg; ambilHalaman; periksaToken; ekstrakPos; antrean (objek fungsi Task 7); sekarang: () => Date }`.

- [ ] **Step 1: Tes unit gagal** (deps palsu): `igSiap` false → `dilewati: 'BELUM_DISIAPKAN'` tanpa panggilan apa pun; kunci tidak didapat → `SEDANG_BERJALAN`; akun pertama `golongan: 'AKUN'` → akun kedua tetap diambil; galat `BATAS` → `setJeda` dipanggil, tidak ada `ambilHalaman` berikutnya, tahap proses tetap jalan; galat `TOKEN` → `simpanStatusToken` dengan galat, tahap proses tetap jalan; `pakai.persen` 85 (ambang 80) → berhenti mengambil akun berikutnya; anggaran AI 2 dengan 5 postingan antre → `ekstrakPos` total `panggilanAi` ≤ 2 dan sisanya tetap `ANTRE`; `sekarang()` melewati batas waktu → berhenti mengklaim; antrean > 2× `maksAi` → `klaimBerikut(true)` (terbaru dulu), selain itu `klaimBerikut(false)`; pengambilan pertama mengikuti kursor sampai `posPertama` atau postingan > 45 hari; `lepasKunci` dipanggil walau `ekstrakPos` melempar.
- [ ] **Step 2: Jalankan** `npx vitest run lib/ig/__tests__/jalan.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Tes DB** `jalan-db.test.ts`: dengan `ambilHalaman` palsu dan rantai AI palsu, dua postingan berbeda tentang lomba yang sama (tenggat kedua lebih lambat) → satu baris `lomba` dengan tenggat terbaru dan `validasi.riwayat` 1 entri; postingan kembar hash → `REPOST` tanpa panggilan AI. Run `npm run uji -- npx vitest run lib/ig` — Expected: PASS.
- [ ] **Step 5: Commit** — `"IG Graph 8/10: orkestrasi ambil-antre-proses dengan batas kuota dan waktu"`

### Task 9: Pemicu dan API (cron, penjadwal, tombol, akun)

**Files:**
- Modify: `lib/radar/harian.ts` (radar `'instagram'` setelah `'lomba'`, `batasDetik: konfig.detikCron`)
- Modify: `lib/cron/harian.ts` (panggil `bersihkanLama`)
- Create: `app/api/cron/lomba-ig-graph/route.ts` (POST, `CRON_SECRET`, `maxDuration = 300`)
- Create: `app/api/lomba/ig/route.ts` (GET status panel; POST `{aksi:'ambil'}` → `after()` + 202-ish `sukses({ dimulai: true })` atau `{ dilewati }`), `app/api/lomba/ig/akun/route.ts` (POST tambah, PATCH aktif), `app/api/lomba/ig/antrean/[kode]/route.ts` (POST coba lagi)
- Create: `lib/ig/panel.ts` (`statusPanel(): Promise<StatusPanelIg>`, `SkemaAkunIg`)
- Test: `lib/ig/__tests__/panel-db.test.ts`, `app/api/lomba/ig/__tests__/rbac.test.ts` (pola tes route yang ada; bila tak ada pola, uji lewat e2e Task 10)

**Interfaces:**
- Produces: `StatusPanelIg = { siap: boolean; berjalanSejak: string | null; ambilTerakhirOk: string | null; jadwalBerikutnya: string | null; jedaSampai: string | null; token: { status: 'SAH' | 'RUSAK' | 'TIDAK_DIPERIKSA' | 'BELUM_ADA'; berlakuSampai: string | null; aksesDataSampai: string | null; sisaHari: number | null }; pakaiMeta: number | null; aiHariIni: { panggilan; visi; gagal }; antrean: …hitungAntrean; peringatanAntrean: boolean; akun: Array<{ username; aktif; terakhirOk; galat }>; gagal: Array<{ kode; akun; permalink; galat }> (maks. 20); jalanTerakhir: RingkasJalan | null }`. `SkemaAkunIg = z.object({ username: z.string().trim().toLowerCase().regex(/^[a-z0-9._]{1,30}$/) })`.
- RBAC: semua route `/api/lomba/ig/**` → 401 tanpa sesi, 403 bila `!bolehRadarLomba(subjek)`; mutasi lewat `withAuditContext`; POST ambil `cekBatas('ig-ambil', 3, 3600)`; tambah akun ditolak bila jumlah aktif ≥ `maksAkun`.

- [ ] **Step 1: Tes gagal** — panel-db: `statusPanel()` setelah sisip 2 antre + 1 gagal → `antrean.antre` 2, `gagal.length` 1; token `berlakuSampai` 5 hari lagi → `sisaHari` 5; tidak ada env token → `siap: false`, `token.status: 'BELUM_ADA'`. Tes cron harian yang ada diperluas: `bersihkanLama` dipanggil.
- [ ] **Step 2: Jalankan** `npm run uji -- npx vitest run lib/ig lib/cron` — Expected: FAIL.
- [ ] **Step 3: Implementasi route & panel**; respons tidak pernah memuat token/secret (tes: `JSON.stringify(statusPanel())` tidak memuat nilai env token palsu).
- [ ] **Step 4: Jalankan** — Expected: PASS; `npm run typecheck` bersih.
- [ ] **Step 5: Commit** — `"IG Graph 9/10: pemicu cron, penjadwal luar, tombol, dan kelola akun"`

### Task 10: Panel "Sumber Instagram", uji sungguhan, dan dokumentasi

**Files:**
- Create: `components/departemen/PanelSumberIg.tsx` (dipasang di `PanelLomba.tsx` hanya bila `bolehRadarLomba`)
- Create: `scripts/cek-ig-graph.ts` (menolak `neondb`; pakai env asli; cetak laporan tanpa token)
- Create: `e2e/lomba-ig.spec.ts`
- Create: `docs/adr/ADR-085-instagram-graph-lomba.md`, `docs/pengetahuan/alur/18-lomba-instagram.md`
- Modify: `docs/ai/HANDOFF.md`, `docs/ai/ENV_SETUP.md`, panduan anggota (bagian Lomba)

**Interfaces:**
- Consumes: `StatusPanelIg` dan route Task 9.

- [ ] **Step 1: e2e gagal** — sebagai pengurus Internal: panel "Sumber Instagram" tampil dengan teks "belum disiapkan Admin" (env uji tanpa token); tambah akun `uji_akun` → muncul di daftar; nonaktifkan → label "Nonaktif"; pengurus departemen lain tidak melihat panel. Run `npm run uji -- npx playwright test e2e/lomba-ig.spec.ts --project=desktop` — Expected: FAIL.
- [ ] **Step 2: Implementasi panel** — pola kartu & tombol `PanelLomba`/`PanelMitra`; tombol "Ambil sekarang" menonaktifkan diri saat `berjalanSejak`; muat ulang tiap 5 detik selama berjalan; tanggal dalam WIB; testid `ig-panel`, `ig-ambil`, `ig-akun-<username>`.
- [ ] **Step 3: Jalankan e2e** — Expected: PASS.
- [ ] **Step 4: Skrip uji sungguhan** `scripts/cek-ig-graph.ts`: `periksaToken`, `ambilHalaman` 1 halaman + halaman kedua dengan kursor untuk setiap akun di argumen (bawaan `infolomba`), cetak jumlah postingan, jenis media, persen kuota, lalu `jalankanImporIg({ pemicu: 'penjadwal' })` terhadap `hmif_uji` dan cetak `RingkasJalan`. Tanpa token → keluar dengan pesan "INSTAGRAM_ACCESS_TOKEN belum diisi" (kode 2). Jalankan sekarang untuk memastikan jalur "belum diisi" — Expected: pesan itu.
- [ ] **Step 5: Dokumentasi** — ADR-085 (keputusan, temuan Meta §7, kepatuhan §8, status "dibangun / diuji tiruan / menunggu uji sungguhan"); alur 18; HANDOFF; ENV_SETUP (semua kunci §5.1 + langkah Meta §11).
- [ ] **Step 6: Verifikasi penuh** — `npm run verify` — Expected: semua lulus. Commit — `"IG Graph 10/10: panel sumber Instagram, skrip uji sungguhan, ADR-085"`.

### Setelah Task 10 (butuh pemilik)

- Pemilik mengisi kredensial (spec §11) di `.env.local`; jalankan `npm run uji -- npx tsx scripts/cek-ig-graph.ts infolomba csrelatedcompetitions`. Baru setelah ini lulus integrasi boleh disebut berhasil; hasilnya dicatat di ADR-085.
- Migrasi 069 ke produksi + push: hanya dengan izin pemilik; lalu isi env Vercel dan Redeploy.
