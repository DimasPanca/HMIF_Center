# Rapat Daring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ruang rapat video di HMIF Center (sampai 100 peserta, tamu lewat tautan, chat, angkat tangan, reaksi,
voting, bagi layar) dengan notulensi otomatis yang menjadi draf form Notulensi.

**Architecture:** Media lewat Cloudflare Realtime SFU yang dipanggil server (peramban tak memegang token).
Sinyal (peserta, chat, tangan, reaksi, voting) disimpan di Neon dan diambil peramban dengan cek berkala adaptif
(2,5 s / 5 s / 8 s) lewat satu endpoint `keadaan`. Transkrip dibuat Web Speech API di peramban tiap peserta,
dirangkum rantai AI Dhana, lalu mengisi `NotulensiForm` lewat `?rapat=<kode>`.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Zod v4, Prisma raw SQL (Neon), Vitest, Playwright.
WebRTC & Web Speech bawaan peramban, Cloudflare dipanggil dengan `fetch`. **Tanpa dependency npm baru.**

**Spec:** `docs/superpowers/specs/2026-12-10-rapat-daring-design.md`

## Global Constraints

- Semua respons API `{ok:true,data}` / `{ok:false,error}` lewat `lib/http/respond.ts` (`sukses`, `gagal`) — K-02.
- Satu skema Zod dipakai klien + server (`lib/rapat/skema.ts`) — K-04.
- Mutasi oleh pengurus lewat `withAuditContext(req, konteks, fn)`; oleh tamu/sistem lewat `withServiceContext(fn)`.
- Audit trigger (`fn_audit`) hanya di tabel `rapat`; tabel sinyal berfrekuensi tinggi tidak diaudit.
- Semua tabel rapat: RLS menyala, `REVOKE ALL … FROM anon, authenticated` (diakses lewat server saja).
- Migrasi `068_rapat_daring.sql` idempotent dari kosong. Uji hanya di `hmif_uji` (`npm run uji -- …`); produksi
  `neondb` hanya setelah pemilik setuju.
- Konstanta spec: maks 100 peserta; video 16/halaman; jeda 2 500 ms (≤30 peserta), 5 000 ms (>30), 8 000 ms
  (tab tersembunyi), ×2 saat hemat; peserta keluar setelah 25 s tanpa cek; rapat berakhir 240 menit setelah
  mulai atau 10 menit tanpa peserta; kuota hemat 300 000, tolak 500 000 panggilan/bulan; transkrip & chat
  dihapus 30 hari setelah rapat selesai; chat ≤1 000 karakter, nama tamu 2–60; voting 2–6 opsi.
- Batas laju (`cekBatas`): buat rapat 10/jam per pengguna; tamu bergabung 10/jam per IP; chat 30/menit per
  peserta; reaksi 20/menit per peserta; transkrip 20/menit per peserta; ringkas 5/jam per rapat.
- Env baru: `CF_REALTIME_APP_ID`, `CF_REALTIME_APP_TOKEN`, `CF_TURN_KEY_ID`, `CF_TURN_KEY_TOKEN`; mode uji
  `RAPAT_SFU=palsu` ditolak saat `NODE_ENV=production`. Tanpa env Cloudflare: halaman menampilkan
  "Rapat daring belum disiapkan Admin", tidak ada yang rusak.
- Teks UI Bahasa Indonesia, gaya skill `hmif-design-linear`. Commit tanpa atribusi Claude; stage file spesifik
  (jangan `git add -A`); `git checkout -- tsconfig.json` setelah verify/build/dev.

## Review Focus

1. Peserta menutup tab tanpa "Keluar" → hilang dari daftar ≤25 s; membuka lagi di tab baru memakai baris
   peserta yang sama (pengurus: per `user_id`; tamu: cookie yang sama), bukan peserta ganda.
2. Token tamu rapat A dipakai di rapat B, setelah rapat SELESAI, atau setelah ditolak/dikeluarkan → 401/403.
3. Dua host menekan "Izinkan" dan "Tolak" pada tamu yang sama bersamaan → satu status akhir, tidak crash.
4. Transkrip panjang (rapat 2 jam, >24 000 karakter) → dirangkum per bagian lalu digabung, bukan dipotong diam-diam.
5. Peramban tanpa Web Speech / izin kamera-mic ditolak → tetap bisa masuk (dengar saja), dan host melihat
   "ucapan X tidak tercatat".

---

### Task 1: Aturan murni & skema

**Files:**
- Create: `lib/rapat/skema.ts`, `lib/rapat/aturan.ts`
- Test: `lib/rapat/__tests__/skema.test.ts`, `lib/rapat/__tests__/aturan.test.ts`

**Interfaces:**
- Produces (`skema.ts`, modul murni, aman di klien):
  - Konstanta: `MAKS_PESERTA=100`, `VIDEO_PER_HALAMAN=16`, `MAKS_DURASI_MENIT=240`, `KOSONG_AKHIRI_MENIT=10`,
    `KADALUARSA_PESERTA_DETIK=25`, `KUOTA_HEMAT=300_000`, `KUOTA_TOLAK=500_000`, `RETENSI_HARI=30`,
    `REAKSI = ['👍','👏','😂','❤️','🎉'] as const`, `KODE_RAPAT = /^hmf-[a-z2-9]{4}-[a-z2-9]{2}$/`.
  - `buatKodeRapat(acak?: () => number): string` — huruf `abcdefghjkmnpqrstuvwxyz23456789`.
  - `SkemaBuatRapat = z.object({ judul: 1..120 trim, departemen_id: z.uuid().nullish() })`
  - `SkemaGabungTamu = z.object({ nama: 2..60 trim })`
  - `TrekPeserta = { nama: string; jenis: 'audio'|'video'|'layar'; rid?: string[] }`
  - `SkemaAksi` = `z.discriminatedUnion('jenis', [...])` dengan jenis: `chat{teks 1..1000}`, `reaksi{emoji∈REAKSI}`,
    `tangan{naik}`, `perangkat{mic,kamera,layar}`, `trek{sesi_sfu: 1..100, trek: TrekPeserta[] ≤3}`,
    `izinkan|tolak|bisukan|keluarkan{peserta_id uuid}`, `cohost{peserta_id, nilai}`,
    `voting_buat{pertanyaan 1..200, opsi: string(1..80)[] 2..6}`, `voting_pilih{voting_id uuid, opsi int ≥0}`,
    `voting_tutup{voting_id}`, `catat{nyala}`, `catat_tak_didukung{}`, `keluar{}`, `akhiri{}`.
  - `SkemaTranskrip = z.object({ potongan: z.array({ teks: 1..2000, mulai_pada: z.iso.datetime({offset:true}) }).min(1).max(30) })`
  - Tipe: `PeranRapat='HOST'|'COHOST'|'PESERTA'`, `StatusPeserta='LOBI'|'MASUK'|'KELUAR'|'DITOLAK'`,
    `PesertaRapat{ id; nama; peran; tamu; status; mic; kamera; layar; tangan_pada: string|null; sesi_sfu: string|null; trek: TrekPeserta[]; dibisukan_pada: string|null; catat_didukung: boolean }`,
    `PesanRapat{ id: number; peserta_id; nama; jenis:'CHAT'|'REAKSI'|'SISTEM'; isi; dibuat_pada }`,
    `VotingRapat{ id; pertanyaan; opsi: string[]; jumlah: number[]; terbuka; pilihan_saya: number|null }`,
    `KeadaanRapat{ rapat:{ kode; judul; status:'AKTIF'|'SELESAI'; mulai_pada; catat; jeda_ms; hemat }; saya:{ id; peran; status }; peserta: PesertaRapat[]|null; pesan: PesanRapat[]; voting: VotingRapat[]|null; kursor: string }`
    (`peserta`/`voting` `null` = tidak berubah sejak kursor).
- Produces (`aturan.ts`, murni):
  - `jedaCekMs(o:{ jumlahPeserta: number; tersembunyi: boolean; hemat: boolean }): number`
  - `urutanTangan(p: PesertaRapat[]): PesertaRapat[]` (yang `tangan_pada` ≠ null, naik menurut waktu)
  - `nomorTangan(p: PesertaRapat[], id: string): number|null` (1-based)
  - `perkiraanPanggilan(detikPeserta: number, jedaMs: number): number` = `ceil(detikPeserta*1000/jedaMs)`
  - `statusKuota(total: number): 'NORMAL'|'HEMAT'|'TOLAK'` (≥300 000 HEMAT, ≥500 000 TOLAK)
  - `halamanVideo<T>(daftar: T[], halaman: number, per = VIDEO_PER_HALAMAN): { isi: T[]; jumlahHalaman: number }`
  - `potongTautan(teks: string): Array<{ teks: string; url?: string }>` — hanya `http(s)://`
  - `aksiHost(jenis: string): boolean` — true untuk izinkan, tolak, bisukan, keluarkan, cohost, voting_buat,
    voting_tutup, catat, akhiri
  - `uraiKursor(k: string|null): { revisi: number; pesan: number }` / `buatKursor(revisi, pesan): string` (`"r.p"`)

- [ ] **Step 1: Tulis tes gagal** — `skema.test.ts`: kode cocok `KODE_RAPAT` untuk 50 kali acak & deterministik dengan
  `acak=()=>0` → `'hmf-aaaa-aa'`; `SkemaAksi` menerima `{jenis:'chat',teks:'halo'}`, menolak chat 1 001 karakter,
  emoji di luar `REAKSI`, voting 1 opsi & 7 opsi. `aturan.test.ts`: `jedaCekMs({jumlahPeserta:30,…false,false})===2500`,
  `31→5000`, `tersembunyi→8000`, `hemat 30→5000`; `perkiraanPanggilan(20*5400, 2500)===43200`;
  `statusKuota(299_999)==='NORMAL'`, `300_000→'HEMAT'`, `500_000→'TOLAK'`; urutan & nomor tangan (3 peserta, satu null);
  `halamanVideo` 17 item → 2 halaman, halaman 2 berisi 1; `potongTautan('lihat https://a.b/c ya')` → 3 bagian, tengah ber-url,
  `javascript:x` tidak jadi url; `buatKursor(3,9)==='3.9'`, `uraiKursor(null)` → `{revisi:-1,pesan:0}`, `uraiKursor('x')` → sama.
- [ ] **Step 2:** `npx vitest run lib/rapat` → Expected: FAIL (modul tidak ada).
- [ ] **Step 3:** Implementasi kedua modul sesuai Interfaces.
- [ ] **Step 4:** `npx vitest run lib/rapat` → Expected: PASS.
- [ ] **Step 5:** Commit `Rapat daring 1/8: aturan & skema murni`.

### Task 2: Migrasi 068 & layanan inti (buat, masuk, tamu, lobi, keadaan)

**Files:**
- Create: `supabase/migrations/068_rapat_daring.sql`, `lib/rapat/service.ts`
- Test: `lib/rapat/__tests__/service-db.test.ts` (pakai `muatEnvUji()`, `describe.skipIf(!adaDb)`)

**Interfaces:**
- Consumes: Task 1 seluruhnya.
- Migrasi: tabel `rapat(id uuid pk default gen_random_uuid(), kode text unique, periode_id uuid fk, departemen_id uuid null fk,
  judul text, dibuat_oleh uuid fk app_user, status text check in ('AKTIF','SELESAI') default 'AKTIF', catat bool default false,
  jeda_ms int not null, mulai_pada timestamptz default now(), selesai_pada timestamptz, perkiraan_panggilan int)`;
  `rapat_sinyal(rapat_id pk fk cascade, revisi bigint default 0)`;
  `rapat_peserta(id uuid pk, rapat_id fk cascade, user_id uuid null fk, nama text, peran text, status text, mic bool, kamera bool,
  layar bool, tangan_pada timestamptz, dibisukan_pada timestamptz, sesi_sfu text, trek jsonb default '[]', tamu_token_hash text,
  catat_didukung bool default true, masuk_pada, keluar_pada, terakhir_aktif timestamptz, detik_hadir int default 0,
  unique(rapat_id,user_id))`; `rapat_pesan(id bigserial pk, rapat_id, peserta_id, jenis, isi, dibuat_pada)`;
  `rapat_voting(id uuid pk, rapat_id, pertanyaan, opsi jsonb, terbuka bool default true, dibuat_pada)`;
  `rapat_suara(voting_id fk cascade, peserta_id fk cascade, opsi int, pk(voting_id,peserta_id))`;
  `rapat_transkrip(id bigserial, rapat_id, peserta_id, teks, mulai_pada)`;
  `rapat_hasil(rapat_id pk fk cascade, ringkasan text, keputusan jsonb, action_items jsonb, penyedia text, dibuat_pada)`.
  Indeks: `rapat_pesan(rapat_id,id)`, `rapat_peserta(rapat_id,status)`, `rapat(status, mulai_pada)`. RLS ENABLE + REVOKE
  semua tabel; `CREATE OR REPLACE TRIGGER trg_audit_rapat … EXECUTE FUNCTION fn_audit()` hanya di `rapat`.
- Produces (`service.ts`, server-only):
  - `type Pemanggil = { jenis:'PENGURUS'; konteks: Konteks } | { jenis:'TAMU'; pesertaId: string; rapatId: string }`
  - `type HasilRapat<T> = { ok:true; nilai:T } | { ok:false; kode:'TIDAK_DITEMUKAN'|'DILARANG'|'PENUH'|'SELESAI'|'VALIDASI_GAGAL'|'KUOTA_HABIS'|'BELUM_MASUK'; pesan:string }`
  - `buatRapat(tx, konteks, input): Promise<HasilRapat<{ kode: string }>>` — tolak bila `statusKuota(pemakaianBulanIni)==='TOLAK'`; `jeda_ms` 2 500 (×2 bila HEMAT); pembuat jadi peserta HOST status MASUK… hanya saat ia memanggil `masukPengurus` (pembuat tetap HOST).
  - `masukPengurus(tx, konteks, kode): Promise<HasilRapat<{ peserta_id: string; status: StatusPeserta }>>` — punya peran di periode aktif → MASUK (HOST bila pembuat); selain itu LOBI; baris lama di-reuse.
  - `gabungTamu(tx, kode, input): Promise<HasilRapat<{ peserta_id: string; token: string }>>` — token 32 byte base64url, disimpan sha256 hex; status LOBI.
  - `pemanggilTamu(tx, kode, token): Promise<Pemanggil|null>` — cocok hash & rapat & status ≠ DITOLAK & rapat AKTIF.
  - `keadaan(tx, pemanggil, kode, kursor: string|null, tersembunyi: boolean): Promise<HasilRapat<KeadaanRapat>>` — perbarui `terakhir_aktif` & `detik_hadir += min(selisih,30)` (tanpa menaikkan revisi); tandai KELUAR peserta basi (>25 s) dan naikkan revisi bila ada; akhiri rapat bila >240 menit; kembalikan `peserta`/`voting` hanya bila revisi > kursor, `pesan` dengan id > kursor (maks 200). Peserta LOBI hanya menerima `rapat` + `saya`.
  - `naikkanRevisi(tx, rapatId): Promise<void>`
  - `akhiriRapat(tx, rapatId): Promise<void>` — SELESAI, semua KELUAR, `perkiraan_panggilan = perkiraanPanggilan(sum detik_hadir, jeda_ms)`.
  - `akhiriRapatBasi(tx): Promise<number>` — AKTIF >240 menit, atau tanpa peserta MASUK aktif selama 10 menit.
  - `pemakaianBulanIni(tx): Promise<number>` — jumlah `perkiraan_panggilan` rapat bulan berjalan (Asia/Jakarta).

- [ ] **Step 1: Tulis migrasi**, lalu `npm run uji -- npm run db:migrate` → Expected: 068 diterapkan ke hmif_uji.
- [ ] **Step 2: Tulis tes gagal** `service-db.test.ts` (data uji dibuat & dihapus di `afterAll`): pembuat → `masukPengurus` →
  MASUK & HOST; pengguna tanpa peran periode → LOBI; `gabungTamu` → LOBI, `pemanggilTamu` dengan token benar → TAMU,
  token salah/kode rapat lain → null; `keadaan` tamu LOBI → `peserta===null`; peserta dengan `terakhir_aktif` 30 s lalu →
  KELUAR setelah `keadaan` pemanggil lain; kursor: panggilan kedua tanpa perubahan → `peserta===null`, `pesan.length===0`;
  `masukPengurus` dua kali → satu baris; rapat dengan 100 peserta MASUK (sisipkan lewat `generate_series`) → peserta ke-101 `PENUH`; `akhiriRapat` → SELESAI & `perkiraan_panggilan` terisi; `buatRapat` saat
  pemakaian ≥500 000 (sisipkan rapat SELESAI ber-`perkiraan_panggilan` 500 000 bulan ini) → `KUOTA_HABIS`.
- [ ] **Step 3:** `npx vitest run lib/rapat/__tests__/service-db.test.ts` → Expected: FAIL.
- [ ] **Step 4:** Implementasi `service.ts`.
- [ ] **Step 5:** Ulangi Step 3 → Expected: PASS.
- [ ] **Step 6:** Commit `Rapat daring 2/8: migrasi 068 & layanan inti`.

### Task 3: Aksi rapat (chat, reaksi, tangan, perangkat, host, voting, catat)

**Files:**
- Modify: `lib/rapat/service.ts`
- Test: `lib/rapat/__tests__/aksi-db.test.ts`

**Interfaces:**
- Consumes: Task 2 (`Pemanggil`, `HasilRapat`, `keadaan`, `naikkanRevisi`, `akhiriRapat`).
- Produces: `aksi(tx, pemanggil, kode, input: unknown): Promise<HasilRapat<KeadaanRapat>>` — validasi `SkemaAksi`;
  peserta harus MASUK (kecuali `keluar`); `aksiHost(jenis)` butuh HOST/COHOST, `cohost` & `akhiri` hanya HOST;
  chat/reaksi → `rapat_pesan` (tanpa revisi); `izinkan` hanya untuk LOBI→MASUK, `tolak` LOBI→DITOLAK (UPDATE … WHERE
  status='LOBI' supaya balapan dua host aman); `bisukan` → `dibisukan_pada=now(), mic=false`; `keluarkan` → DITOLAK;
  `voting_pilih` upsert suara pada voting terbuka; `catat{nyala}` → `rapat.catat` + pesan SISTEM; `trek` simpan
  `sesi_sfu`/`trek`; kembalikan `keadaan(…)` terbaru (kursor dari input `kursor` opsional di body).
  `tambahTranskrip(tx, pemanggil, kode, input: unknown): Promise<HasilRapat<{ disimpan: number }>>` — hanya bila
  `rapat.catat`; aksi `catat_tak_didukung` → `catat_didukung=false` + revisi; `izinkan` saat sudah 100 MASUK → `PENUH`.

- [ ] **Step 1: Tulis tes gagal** `aksi-db.test.ts`: chat muncul di `pesan` pemanggil lain; reaksi emoji di luar daftar →
  VALIDASI_GAGAL; peserta PESERTA memanggil `izinkan` → DILARANG; host `izinkan` tamu LOBI → MASUK, `izinkan` kedua
  → tetap MASUK tanpa galat; `tolak` setelah `izinkan` → tak mengubah (sudah MASUK); `keluarkan` → `pemanggilTamu`
  null; tangan naik dua peserta → `nomorTangan` 1 & 2; voting 3 opsi, dua orang memilih, satu mengganti → `jumlah`
  benar, `pilihan_saya` benar; `voting_pilih` setelah `voting_tutup` → DILARANG; `tambahTranskrip` saat catat mati →
  `disimpan:0`, saat nyala → tersimpan; COHOST memanggil `akhiri` → DILARANG.
- [ ] **Step 2:** `npx vitest run lib/rapat/__tests__/aksi-db.test.ts` → Expected: FAIL.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Ulangi Step 2 → Expected: PASS; `npx vitest run lib/rapat` → PASS.
- [ ] **Step 5:** Commit `Rapat daring 3/8: aksi rapat & voting`.

### Task 4: Proksi Cloudflare SFU & TURN

**Files:**
- Create: `lib/rapat/sfu.ts`
- Test: `lib/rapat/__tests__/sfu.test.ts`

**Interfaces:**
- Produces:
  - `sfuSiap(): boolean` — env Cloudflare lengkap, atau `RAPAT_SFU=palsu` di luar produksi.
  - `sfuPalsu(): boolean`
  - `type OpSfu = { op:'sesi' } | { op:'trek'; sdp?: string; trek: Array<{ lokasi:'lokal'; mid: string; nama: string } | { lokasi:'remote'; sesi: string; nama: string; rid?: string }> } | { op:'renegosiasi'; sdp: string } | { op:'tutup'; sdp?: string; mid: string[] }`
  - `SkemaOpSfu` (Zod untuk `OpSfu`).
  - `panggilSfu(sesiSaya: string|null, op: OpSfu, ambil = fetch): Promise<{ ok:true; data: unknown } | { ok:false; status:number; pesan:string }>` —
    basis `https://rtc.live.cloudflare.com/v1/apps/${CF_REALTIME_APP_ID}`, bearer `CF_REALTIME_APP_TOKEN`;
    `sesi` → `POST /sessions/new`; `trek` → `POST /sessions/{sesi}/tracks/new` (map ke `{location:'local'|'remote', mid, trackName, sessionId, simulcast:{preferredRid}}`);
    `renegosiasi` → `PUT /sessions/{sesi}/renegotiate`; `tutup` → `PUT /sessions/{sesi}/tracks/close`. Batas waktu 10 s.
    Mode palsu: kembalikan `{ palsu:true, sessionId:'palsu-…' }` tanpa jaringan.
  - `serverIce(ambil = fetch): Promise<RTCIceServer[]>` — `POST https://rtc.live.cloudflare.com/v1/turn/keys/${CF_TURN_KEY_ID}/credentials/generate-ice-servers` `{ttl: 14400}`; gagal/tanpa TURN → `[{ urls: 'stun:stun.cloudflare.com:3478' }]`.
  - `sesiRemoteSah(sesiDiminta: string[], sesiPesertaMasuk: string[]): boolean` — semua yang diminta milik peserta MASUK rapat yang sama.

- [ ] **Step 1: Tulis tes gagal** `sfu.test.ts` dengan `ambil` tiruan: `sesi` memanggil URL `…/sessions/new` dengan header
  `Authorization: Bearer <token uji>`; `trek` remote memetakan `rid` ke `simulcast.preferredRid`; respons 500 →
  `{ok:false,status:502}`; `serverIce` gagal → STUN saja; `sesiRemoteSah(['a'],['a','b'])===true`, `(['c'],['a'])===false`;
  `sfuPalsu()` false bila `NODE_ENV=production` walau `RAPAT_SFU=palsu`.
- [ ] **Step 2:** `npx vitest run lib/rapat/__tests__/sfu.test.ts` → Expected: FAIL.
- [ ] **Step 3:** Implementasi.
- [ ] **Step 4:** Ulangi Step 2 → Expected: PASS.
- [ ] **Step 5:** Commit `Rapat daring 4/8: proksi Cloudflare SFU & TURN`.

### Task 5: Route API, cookie tamu, middleware

**Files:**
- Create: `lib/rapat/pemanggil.ts`, `app/api/rapat/route.ts`, `app/api/rapat/[kode]/masuk/route.ts`,
  `app/api/rapat/[kode]/keadaan/route.ts`, `app/api/rapat/[kode]/aksi/route.ts`, `app/api/rapat/[kode]/sfu/route.ts`,
  `app/api/rapat/[kode]/transkrip/route.ts`, `app/api/rapat/tamu/[kode]/route.ts`
- Modify: `middleware.ts` (RUTE_PUBLIK + komentar: `/gabung`, `/api/rapat` — setiap handler menentukan pemanggil sendiri)
- Test: `lib/rapat/__tests__/pemanggil.test.ts`

**Interfaces:**
- Consumes: Task 2–4.
- Produces:
  - `NAMA_COOKIE_TAMU = 'hmif_rapat_tamu'`; nilai `"<kode>.<token>"`, httpOnly, sameSite lax, secure di produksi, maxAge 6 jam.
  - `uraiCookieTamu(nilai: string|undefined, kode: string): string|null` (murni).
  - `pemanggilRapat(req: Request, kode: string, tx): Promise<Pemanggil|null>` — sesi pengurus dulu (`konteksSaatIni`), lalu cookie tamu.
  - Route: `POST /api/rapat` (buat; 401 tanpa sesi; 10/jam), `POST /[kode]/masuk`, `POST /tamu/[kode]` (set cookie; 10/jam per `ipDari`),
    `GET /[kode]/keadaan?kursor=&tersembunyi=1`, `POST /[kode]/aksi` (chat 30/menit, reaksi 20/menit), `POST /[kode]/sfu`
    (body `OpSfu`; `sesi` menyimpan sessionId ke peserta lewat aksi `trek`; `trek` remote dicek `sesiRemoteSah`; sertakan
    `iceServers` pada respons `sesi`; `503 BELUM_DISIAPKAN` bila `!sfuSiap()`), `POST /[kode]/transkrip` (20/menit).
  - Kode → status HTTP: TIDAK_DITEMUKAN 404, DILARANG 403, BELUM_MASUK 403, PENUH 409, SELESAI 410, VALIDASI_GAGAL 422, KUOTA_HABIS 429.

- [ ] **Step 1: Tulis tes gagal** `pemanggil.test.ts`: `uraiCookieTamu('hmf-aaaa-aa.tok','hmf-aaaa-aa')==='tok'`, kode lain → null,
  tanpa titik / kosong → null.
- [ ] **Step 2:** `npx vitest run lib/rapat/__tests__/pemanggil.test.ts` → Expected: FAIL.
- [ ] **Step 3:** Implementasi `pemanggil.ts`, semua route, middleware.
- [ ] **Step 4:** Ulangi Step 2 → PASS; `npm run typecheck` → Expected: 0 galat.
- [ ] **Step 5:** Commit `Rapat daring 5/8: route API & akses tamu`.

### Task 6: Halaman & UI rapat (tanpa media) + menu

**Files:**
- Create: `app/(dashboard)/rapat/page.tsx`, `app/(dashboard)/rapat/[kode]/page.tsx`, `app/gabung/[kode]/page.tsx`,
  `components/rapat/DaftarRapat.tsx`, `components/rapat/DialogBuatRapat.tsx`, `components/rapat/RuangRapat.tsx`,
  `components/rapat/useSaluranRapat.ts`, `components/rapat/GridPeserta.tsx`, `components/rapat/PanelSamping.tsx`
  (tab Peserta / Chat / Ruang tunggu), `components/rapat/BilahKontrol.tsx`, `components/rapat/DialogVoting.tsx`,
  `components/rapat/FormGabungTamu.tsx`
- Modify: `lib/navigasi/menu.ts` (item `rapat: { label:'Rapat Daring', href:'/rapat', ikon:'rapat', syarat: <izin baca dasar semua pengurus> }`
  sebagai grup sendiri tepat setelah `beranda` di setiap peran) + ikon `rapat` (lucide `Video`) di pemetaan ikon sidebar
- Test: `e2e/rapat.spec.ts`

**Interfaces:**
- Consumes: Task 1 tipe & aturan, Task 5 route.
- Produces:
  - `useSaluranRapat(kode: string, mode: 'pengurus'|'tamu'): { keadaan: KeadaanRapat|null; peserta: PesertaRapat[]; pesan: PesanRapat[]; voting: VotingRapat[]; kirim(aksi: z.input<typeof SkemaAksi>): Promise<boolean>; galat: string|null }` —
    menggabungkan delta (peserta/voting diganti bila tak null, pesan ditambahkan unik per id, maks 500 di memori),
    jeda dari `keadaan.rapat.jeda_ms` dan 8 000 ms saat `document.hidden`; berhenti saat SELESAI/DITOLAK.
  - Antarmuka `SaluranRapat` (tipe hasil hook di atas) — titik ganti ke WebSocket kelak.
  - `RuangRapat({ kode, mode })` — pratinjau → masuk; tamu LOBI melihat "Menunggu diizinkan host"; DITOLAK melihat pesan; SELESAI
    melihat "Rapat telah berakhir" (+ tautan hasil untuk pengurus).
  - Halaman `/rapat` memanggil `akhiriRapatBasi` saat dimuat, menampilkan "Rapat daring belum disiapkan Admin" bila `!sfuSiap()`,
    peringatan kuota HEMAT/TOLAK, dan untuk ADMIN angka `pemakaianBulanIni` dari 500 000.
  - Panel Peserta (host) menandai peserta `catat_didukung=false` saat pencatatan aktif: "ucapan tidak tercatat".
- E2E (`RAPAT_SFU=palsu DHANA_PENYEDIA=palsu npm run uji -- npm run test:e2e -- rapat`, desktop saja, menolak `neondb`,
  akun sementara dibuat & dinonaktifkan seperti `e2e/lomba-ekstrak.spec.ts`): host membuat rapat → menyalin tautan; konteks
  kedua membuka `/gabung/<kode>` sebagai tamu "Tamu Uji" → menunggu; host mengizinkan dari tab Ruang tunggu ≤10 s → tamu masuk;
  tamu chat "halo host" → tampil di host ≤10 s; tamu angkat tangan → host melihat "✋ Tamu Uji (1)"; host buat voting 2 opsi,
  tamu memilih → host melihat jumlah 1; host Akhiri → tamu melihat "Rapat telah berakhir".

- [ ] **Step 1: Tulis e2e gagal** `e2e/rapat.spec.ts` sesuai alur di atas.
- [ ] **Step 2:** Jalankan perintah e2e → Expected: FAIL (halaman tidak ada).
- [ ] **Step 3:** Implementasi halaman, komponen, hook, menu (media diwakili ubin nama/inisial).
- [ ] **Step 4:** Jalankan e2e → Expected: PASS; `npx vitest run lib/navigasi` → PASS (perbarui tes menu bila menghitung item).
- [ ] **Step 5:** Commit `Rapat daring 6/8: halaman & UI rapat`.

### Task 7: Media WebRTC (kamera, mic, bagi layar, simulcast, halaman video)

**Files:**
- Create: `components/rapat/useMediaRapat.ts`, `components/rapat/UbinVideo.tsx`, `components/rapat/PratinjauPerangkat.tsx`
- Modify: `components/rapat/RuangRapat.tsx`, `components/rapat/GridPeserta.tsx`, `components/rapat/BilahKontrol.tsx`
- Test: `lib/rapat/__tests__/rencana-tarik.test.ts` (logika murni di `lib/rapat/aturan.ts`)

**Interfaces:**
- Consumes: Task 4 `OpSfu` via `POST /api/rapat/[kode]/sfu`, Task 6 `useSaluranRapat().kirim({jenis:'trek'|'perangkat'})`.
- Produces:
  - (murni, `aturan.ts`) `rencanaTarik(o:{ saya: string; peserta: PesertaRapat[]; halaman: number; sorot: string|null; sudah: string[] }): { tarik: Array<{ sesi: string; nama: string; rid?: 'h'|'l' }>; lepas: string[] }` —
    semua trek audio peserta MASUK lain yang mic menyala; video lapis `l` hanya untuk peserta di halaman aktif (16); trek `layar`
    dan peserta disorot lapis `h`; `lepas` = trek di `sudah` yang tak lagi direncanakan; kunci trek `"<sesi>/<nama>"`.
  - `useMediaRapat(kode, saluran): { aliranLokal: MediaStream|null; aliranRemote: Map<string, MediaStream>; mic; kamera; layar; setMic(b); setKamera(b); bagiLayar(b); galatPerangkat: string|null; palsu: boolean }` —
    satu `RTCPeerConnection` (bundlePolicy `max-bundle`, iceServers dari respons `sesi`); kirim video simulcast
    `sendEncodings:[{rid:'h',maxBitrate:900_000},{rid:'l',scaleResolutionDownBy:4,maxBitrate:150_000}]`; tarik/lepas mengikuti
    `rencanaTarik` dengan renegosiasi saat SFU meminta; menaati `dibisukan_pada` baru (mematikan mic sekali); izin perangkat
    ditolak → masuk tanpa kirim media (`galatPerangkat` diisi); mode palsu → tidak membuat koneksi.
- [ ] **Step 1: Tulis tes gagal** `rencana-tarik.test.ts`: 20 peserta video, halaman 1 → 16 video `l` + semua audio mic nyala;
  halaman 2 → 4 video, 16 video halaman 1 ada di `lepas`; peserta berbagi layar → trek `layar` `h`; diri sendiri tak pernah ditarik;
  peserta LOBI/KELUAR tak ditarik.
- [ ] **Step 2:** `npx vitest run lib/rapat/__tests__/rencana-tarik.test.ts` → Expected: FAIL.
- [ ] **Step 3:** Implementasi `rencanaTarik`, hook, komponen.
- [ ] **Step 4:** Ulangi Step 2 → PASS; e2e `rapat` (Task 6) tetap PASS.
- [ ] **Step 5:** Commit `Rapat daring 7/8: media WebRTC lewat Cloudflare`. Uji media nyata dicatat sebagai langkah pemilik (butuh kunci Cloudflare).

### Task 8: Notulensi otomatis, hasil rapat, prefill form, pembersihan, dokumen

**Files:**
- Create: `lib/rapat/ringkas.ts`, `lib/rapat/notulensi.ts`, `components/rapat/usePencatat.ts`, `components/rapat/BannerCatat.tsx`,
  `app/(dashboard)/rapat/[kode]/hasil/page.tsx`, `components/rapat/HasilRapat.tsx`, `app/api/rapat/[kode]/ringkas/route.ts`,
  `docs/adr/ADR-084-rapat-daring.md`
- Modify: `lib/rapat/service.ts` (`hasilRapat`, `simpanRingkasan`, `bersihkanRapatLama`), `lib/dhana/penyedia-palsu.ts`
  (jawaban palsu untuk penanda `RINGKAS_RAPAT`), `components/notulensi/NotulensiForm.tsx` (prop `isian?: IsianNotulensi`
  dipakai bila `awal === null`), `app/(dashboard)/sekretariat/notulensi/baru/page.tsx` (`?rapat=<kode>`), `lib/cron/harian.ts`
  (panggil `akhiriRapatBasi` & `bersihkanRapatLama`), `components/rapat/RuangRapat.tsx` (tombol Catat, banner, akhiri → ringkas),
  `docs/ai/HANDOFF.md`, `docs/panduan/anggota.md`, `docs/pengetahuan/alur/` (berkas alur rapat baru)
- Test: `lib/rapat/__tests__/ringkas.test.ts`, `lib/rapat/__tests__/notulensi.test.ts`, `lib/rapat/__tests__/hasil-db.test.ts`; perluas `e2e/rapat.spec.ts`

**Interfaces:**
- Consumes: Task 2–3 (`tambahTranskrip`, `akhiriRapat`), `tanyaAi` (`lib/dhana/penyedia.ts`), `buatNotulensi` (tak diubah).
- Produces:
  - `PENANDA_RINGKAS = 'RINGKAS_RAPAT'`; `BATAS_BAGIAN = 20_000` karakter; `type BarisTranskrip = { nama: string; teks: string; waktu: string }`;
    `type RingkasanRapat = { ringkasan: string; keputusan: string[]; action_items: Array<{ tugas: string; pic_nama: string|null; deadline: string|null }> }`.
  - `bagiTranskrip(baris: BarisTranskrip[], batas = BATAS_BAGIAN): string[]` (murni; tak memotong di tengah baris).
  - `rapikanRingkasan(teksAi: string): RingkasanRapat|null` (murni; JSON di dalam teks; buang item kosong; deadline bukan YYYY-MM-DD → null).
  - `ringkasTranskrip(baris, meta:{ judul: string; tanggal: string }, opsi?:{ rantai?: readonly Penyedia[] }): Promise<{ ok:true; nilai: RingkasanRapat; penyedia: string } | { ok:false; pesan: string }>` —
    satu bagian → satu panggilan; >1 bagian → ringkasan per bagian lalu satu panggilan gabungan.
  - `type IsianNotulensi = { judul; tanggal; waktu_mulai; waktu_selesai; tempat; departemen_id: string|null; konten: JSONContent; keputusan: string[]; kehadiran: Array<{ user_id: string; status:'HADIR' }>; action_items: Array<{ tugas; pic_id: string|null; deadline: string|null }> }`
  - `isianNotulensiDari(hasil: HasilRapatData, pengurus: Array<{ id: string; nama: string }>): IsianNotulensi` (murni) — tempat
    `'Rapat daring HMIF Center'`; jam Asia/Jakarta `HH:MM`; PIC dicocokkan nama tanpa beda huruf/spasi (tak cocok → null, nama
    ditaruh di tugas "(PIC: X)"); konten: Ringkasan, Hasil voting (pertanyaan: opsi — jumlah), Tamu (daftar nama).
  - `hasilRapat(tx, konteks, kode): Promise<HasilRapat<HasilRapatData>>` — boleh: host/cohost, pengurus yang pernah MASUK, atau
    `bolehTulisNotulensi`; `HasilRapatData = { rapat; kehadiran; tamu: string[]; transkrip: BarisTranskrip[]; chat; voting; ringkasan: RingkasanRapat|null; tak_tercatat: string[] }`.
  - `bersihkanRapatLama(tx): Promise<number>` — hapus `rapat_transkrip` & `rapat_pesan` rapat yang selesai >30 hari.
  - `usePencatat({ aktif, micNyala, kirim })` — `SpeechRecognition|webkitSpeechRecognition`, `lang='id-ID'`, `continuous`,
    hasil final dikumpulkan & dikirim ke `/transkrip` tiap 10 s; restart saat `onend` selama aktif; tak didukung → kirim aksi
    `catat_tak_didukung` sekali.
  - Layar persetujuan saat pencatatan dinyalakan / tamu masuk saat aktif: "Rapat ini sedang dicatat. Ucapan Anda diubah menjadi
    teks oleh peramban (Chrome mengirim suara ke layanan Google) dan dirangkum AI untuk notulensi."
- [ ] **Step 1: Tulis tes gagal** `ringkas.test.ts`: `bagiTranskrip` 3 baris × 9 000 karakter, batas 20 000 → 2 bagian, tiap baris utuh;
  `rapikanRingkasan('ok {"ringkasan":"R","keputusan":["A",""],"action_items":[{"tugas":"T","pic_nama":"Budi","deadline":"besok"}]}')`
  → keputusan `['A']`, deadline null; teks tanpa JSON → null; `ringkasTranskrip` dengan penyedia tiruan & 2 bagian → 3 panggilan,
  hasil dari panggilan gabungan. `notulensi.test.ts`: PIC "budi  santoso" cocok "Budi Santoso"; PIC tak dikenal → `pic_id:null` & tugas
  berisi "(PIC: X)"; kehadiran hanya pengurus (tamu ke konten); waktu `2026-12-10T02:05:00Z` → `09:05`.
  `hasil-db.test.ts`: pengurus yang tak hadir & tak boleh menulis notulensi → DILARANG; host → data lengkap; `bersihkanRapatLama`
  menghapus transkrip rapat selesai 31 hari lalu dan menyisakan yang 29 hari.
- [ ] **Step 2:** `npx vitest run lib/rapat` → Expected: FAIL pada tes baru.
- [ ] **Step 3:** Implementasi modul, route ringkas (host/cohost; 5/jam; dipanggil otomatis lewat `after()` saat `akhiri`
  bila pernah dicatat), halaman hasil, prefill form, cron, penyedia palsu.
- [ ] **Step 4:** Perluas e2e: sebelum Akhiri, host Mulai catat → tamu melihat banner "Sedang dicatat"; sisipkan transkrip lewat
  `POST /transkrip` dari konteks tamu; Akhiri → halaman hasil menampilkan ringkasan palsu → **Jadikan notulensi** membuka form
  dengan judul rapat & tempat "Rapat daring HMIF Center" terisi. Jalankan `npx vitest run lib/rapat` dan e2e `rapat` → Expected: PASS.
- [ ] **Step 5:** Tulis ADR-084 (keputusan spec, hitungan kuota, privasi pencatatan), perbarui HANDOFF, panduan, alur.
- [ ] **Step 6:** `npm run verify` → Expected: hijau; `git checkout -- tsconfig.json`.
- [ ] **Step 7:** Commit `Rapat daring 8/8: notulensi otomatis & hasil rapat`.

## Setelah semua task

- Tinjauan seluruh cabang (review package) → perbaikan Critical/Important satu putaran.
- Minta persetujuan pemilik untuk migrasi 068 ke produksi, lalu push ke `main` (`git push origin HEAD:main`).
- Pemilik: buat akun Cloudflare, aktifkan Realtime + TURN key, isi 4 env di Vercel, Redeploy, uji media nyata 2–3 perangkat.
