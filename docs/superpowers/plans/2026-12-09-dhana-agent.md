# Dhana Agent + Buku Alur — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dhana answers each feature's flow in detail. It can draft new items (form, proker, kanban, gantt, kendala, notulensi, lomba, surat, ruangan): first it asks questions, then it shows an editable preview card. After the user confirms, the browser calls the feature's existing API.

**Architecture:**
- The AI always returns a JSON envelope (`jawaban` | `pertanyaan` | `draf`), and the server validates it.
- A client-safe action registry turns a draft into calls to the existing routes. The server checks permissions with `can()` and maps reference names to ids.
- Nothing is written until the user presses Konfirmasi. The write goes through the existing route, so its guard and audit apply. The audit row gets the label "(via Dhana)".

**Tech Stack:** Next.js 15 App Router, React 19, Zod v4 (`z.toJSONSchema`), Vitest, Playwright, rantai penyedia Gemini/Groq/OpenRouter.

**Spec:** `docs/superpowers/specs/2026-12-09-dhana-agent-design.md`

## Global Constraints

- Tidak ada dependency baru (CLAUDE.md, SYSTEM_DESIGN §2).
- K-04: draf divalidasi dengan skema Zod yang sama dengan route tujuan.
- Data pribadi (aspirasi, mahasiswa, bakat, prestasi, kontak darurat, nomor HP, nama orang) TIDAK pernah dikirim ke AI.
- Aksi yang dilarang: RAB, LPJ, nota, TOR, proposal; user/peran/periode/pengurus/kontak darurat/backup/audit; semua approve/reject/verifikasi/terbit/kunci/hapus.
- Batas 30 permintaan per jam per pengguna; sama dengan sekarang.
- `MAKS_TOKEN` 2048 (dari 900).
- Jawaban tanpa em dash (`tanpaEmDash` tetap dipakai).
- Setiap tugas ditutup dengan `npm run verify` hijau. Commit tanpa atribusi Claude, dan hanya berkas yang disebut (bukan `git add -A`). Setelah `next build`, jalankan `git checkout -- tsconfig.json`.
- Uji DB hanya di `hmif_uji` (`npm run uji -- …`). Jangan pernah ke `neondb`.

## Review Focus

1. **AI mengarang uuid atau nama rujukan yang tidak ada di opsi.** Rujukan harus menjadi `null`, lalu pengguna memilih di dropdown. Rujukan tidak boleh lolos ke body. (Tes di Task 3.)
2. **AI meminta aksi yang tidak boleh untuk peran itu** (mis. Anggota → `surat.draf`) atau aksi yang tidak ada (`rab.buat`). Server membalas `jawaban` penolakan, bukan draf. (Tes di Task 4.)
3. **JSON rusak atau dibungkus ```json.** Cukup diurai sekali ulang; kalau masih gagal, kirim `jawaban` permintaan maaf, bukan 500. (Tes di Task 2 dan Task 4.)
4. **Pengguna mengedit pratinjau menjadi tidak sah** (judul kosong). Tombol Konfirmasi menampilkan galat skema dan tidak memanggil API. (Tes di Task 5.)
5. **Langkah kedua form gagal setelah langkah pertama berhasil.** Kartu menampilkan "Form DRAF sudah dibuat, tapi pertanyaan gagal disimpan" beserta tautan ke builder. Tidak boleh diam-diam gagal. (Tes di Task 5.)

---

### Task 1: Buku alur + gaya jawaban rinci

**Files:**
- Create: `docs/pengetahuan/alur/01-proker.md`, `02-form.md`, `03-kanban.md`, `04-gantt.md`, `05-kendala.md`, `06-notulensi.md`, `07-kepanitiaan-acara.md`, `08-surat.md`, `09-sk-aktif.md`, `10-ruangan.md`, `11-aset.md`, `12-lomba.md`, `13-rab.md`, `14-nota.md`, `15-lpj.md`, `16-akun-profil.md`
- Modify: `lib/dhana/pengetahuan.ts` (tambah `muatAlur()`), `lib/dhana/prompt.ts` (`pilihKonteks`, `instruksiSistem`), `lib/dhana/penyedia.ts:30` (`MAKS_TOKEN = 2048`), `app/api/dhana/route.ts`
- Test: `lib/dhana/__tests__/prompt.test.ts` (sudah ada, tambah kasus)

**Interfaces:**
- Produces: `muatAlur(): Promise<BagianGuide[]>`. Satu `BagianGuide` per BERKAS (tidak dipotong per judul), `dokId = 'alur-NN'`, `judul` = judul H1 berkas.
- Produces: `pilihKonteks(guide, pesan, aturan = [], alur = []): BagianGuide[]`. Parameter keempat baru.
- Produces: `RE_CARA = /cara|langkah|bikin|buat|ajukan|mengajukan|gimana|bagaimana|step|tutorial|alur/i`, di-export.

- [ ] **Step 1: Tulis buku alur.**
  - Tiap berkas mengikuti urutan judul: `# <Fitur>`, `## Siapa yang boleh`, `## Letak menu`, `## Isian`, `## Langkah`, `## Status dan siapa yang menindaklanjuti`, `## Kesalahan umum`, `## Tips`.
  - Isinya diturunkan dari route/service/`MATRIKS` yang sebenarnya dan dicocokkan dengan `docs/panduan/*.md`. Jangan mengarang tombol.
  - Panjang tiap berkas maksimal 6.000 karakter.

- [ ] **Step 2: Tulis tes yang gagal** di `prompt.test.ts`:

```ts
it('pertanyaan cara memakai satu alur UTUH di urutan pertama', () => {
  const alur = [{ dokId: 'alur-01', id: 'alur-01', judul: 'Proker', dokJudul: 'Buku alur', teks: 'x'.repeat(5000) + ' proker' }];
  const k = pilihKonteks([], [{ peran: 'pengguna', teks: 'ajarin saya cara bikin proker step by step' }], [], alur as never);
  expect(k[0]?.dokId).toBe('alur-01');
  expect(k[0]?.teks.length).toBe(5007);
});
it('pertanyaan bukan cara tidak menyertakan alur', () => {
  const k = pilihKonteks([], [{ peran: 'pengguna', teks: 'siapa ketua himpunan' }], [], [/* alur proker */] as never);
  expect(k.some((b) => b.dokId.startsWith('alur-'))).toBe(false);
});
it('instruksi meminta jawaban lengkap, bukan ringkas', () => {
  const s = instruksiSistem([], 'Budi');
  expect(s).toMatch(/lengkap/);
  expect(s).not.toMatch(/ringkas/);
});
```

- [ ] **Step 3: Jalankan** `npx vitest run lib/dhana/__tests__/prompt.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implementasi.**
  - `muatAlur` membaca `docs/pengetahuan/alur/*.md` dengan pola cache yang sama seperti `muatPengetahuan`.
  - `pilihKonteks` mengambil maksimal satu alur teratas (`cari`/`cariLonggar` atas judul + teks) bila `RE_CARA` cocok pada pertanyaan terakhir. Alur diletakkan pertama, dengan batas 6.000 karakter, sebelum guide/aturan; jatah guide turun menjadi 2.500.
  - Aturan "Bahasa Indonesia yang ramah, jelas, dan ringkas" di `instruksiSistem` diganti menjadi: lengkap dan hangat, langkah bernomor, nama menu **tebal**, sebutkan isian wajib, status, dan penyetuju, tutup dengan "Setelah itu…", dan tawarkan "Mau aku buatkan drafnya?" bila fitur bisa dibuat Dhana.
  - Route memanggil `muatAlur()`.

- [ ] **Step 5: Jalankan** tes yang sama. Expected: PASS. Lalu `npm run verify`.

- [ ] **Step 6: Commit** `git commit -m "Dhana: buku alur per fitur dan jawaban rinci"` (berkas di atas saja).

---

### Task 2: Amplop JSON + mode JSON penyedia + penyedia palsu

**Files:**
- Create: `lib/dhana/agent/amplop.ts`, `lib/dhana/penyedia-palsu.ts`
- Modify: `lib/dhana/penyedia.ts`
- Test: `lib/dhana/__tests__/amplop.test.ts`, `lib/dhana/__tests__/penyedia.test.ts` (tambah)

**Interfaces:**
- Produces (`amplop.ts`, client-safe):
  - `SkemaButirTanya = z.object({ id: z.string().min(1).max(40), tanya: z.string().min(3).max(300), tipe: z.enum(['satu','banyak','teks']), opsi: z.array(z.string().min(1).max(120)).max(8).default([]), boleh_lainnya: z.boolean().default(true) })`
  - `SkemaAmplop`: discriminatedUnion `jenis` atas
    - `{jenis:'jawaban', teks: string(1..12000)}`
    - `{jenis:'pertanyaan', pengantar: string(0..500), butir: array(SkemaButirTanya).min(1).max(4)}`
    - `{jenis:'draf', aksi: string, ringkasan: string(1..500), isi: z.record(z.string(), z.unknown()), rujukan: z.record(z.string(), z.string().nullable()).default({})}`
  - `type Amplop = z.infer<typeof SkemaAmplop>`
  - `uraiAmplop(teks: string): { ok: true; amplop: Amplop } | { ok: false; galat: string }`
- Produces (`penyedia.ts`): `tanyaAi(sistem, pesan, opsi?: { json?: boolean })`. Bila `json` = true, Gemini mengirim `generationConfig.responseMimeType = 'application/json'`, dan Groq/OpenRouter mengirim `response_format: { type: 'json_object' }`.
- Produces (`penyedia-palsu.ts`): `penyediaPalsu: Penyedia`, aktif bila `process.env.DHANA_PENYEDIA === 'palsu' && process.env.NODE_ENV !== 'production'`. `RANTAI_PENYEDIA` menjadi `[penyediaPalsu]` saja bila aktif. Skenarionya deterministik:
  - Pesan terakhir berisi "studi banding" tanpa "Jawaban:" → amplop `pertanyaan` dengan 2 butir.
  - Pesan berisi "Jawaban:" → amplop `draf` aksi `form.buat`, judul "Pendaftaran Studi Banding", 1 bagian, 3 pertanyaan.
  - Pesan berisi "draf rab" → `draf` aksi `rab.buat`.
  - Selain itu → `jawaban` "Halo dari penyedia palsu."

- [ ] **Step 1: Tes yang gagal** (`amplop.test.ts`):

```ts
it('mengurai amplop dalam pagar ```json', () => {
  const h = uraiAmplop('```json\n{"jenis":"jawaban","teks":"hai"}\n```');
  expect(h).toEqual({ ok: true, amplop: { jenis: 'jawaban', teks: 'hai' } });
});
it('menolak jenis tak dikenal dan JSON rusak dengan pesan galat', () => {
  expect(uraiAmplop('{"jenis":"hapus"}').ok).toBe(false);
  expect(uraiAmplop('bukan json').ok).toBe(false);
});
it('pertanyaan dibatasi 1-4 butir', () => {
  const butir = Array.from({ length: 5 }, (_, i) => ({ id: `b${i}`, tanya: 'Tanya apa?', tipe: 'teks' }));
  expect(uraiAmplop(JSON.stringify({ jenis: 'pertanyaan', pengantar: '', butir })).ok).toBe(false);
});
```

  Di `penyedia.test.ts`, tes body fetch Gemini dengan `json: true` berisi `responseMimeType: 'application/json'`, dan body Groq berisi `response_format.type === 'json_object'`.

- [ ] **Step 2: Jalankan** `npx vitest run lib/dhana/__tests__/amplop.test.ts lib/dhana/__tests__/penyedia.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementasi.** `uraiAmplop` membuang pagar ``` dan mengambil `{…}` terluar sebelum `JSON.parse`, lalu `SkemaAmplop.safeParse`. Pesan galat = issue pertama.
- [ ] **Step 4: Jalankan** tes. Expected: PASS. `npm run verify`.
- [ ] **Step 5: Commit** `"Dhana: amplop JSON, mode JSON penyedia, penyedia palsu uji"`.

---

### Task 3: Registri aksi + rujukan + aksi `form.buat`

**Files:**
- Create: `lib/dhana/agent/aksi.ts` (client-safe), `lib/dhana/agent/rujukan.ts` (server-only), `lib/dhana/agent/aksi/form.ts`
- Test: `lib/dhana/__tests__/aksi.test.ts`

**Interfaces:**
- Produces (`aksi.ts`):
  - `type KodeAksi = 'form.buat' | 'proker.buat' | 'kanban.buat' | 'gantt.task' | 'kendala.buat' | 'notulensi.buat' | 'lomba.buat' | 'surat.draf' | 'ruangan.booking'`
  - `type JenisRujukan = 'departemen' | 'proker' | 'kepanitiaan' | 'ruangan' | 'chart_gantt'`
  - `interface LangkahPanggil { metode: 'POST' | 'PUT' | 'PATCH'; url: string; body: unknown }`. `url` boleh memuat `{id}`, yang diganti dengan `data.id` dari langkah sebelumnya.
  - `interface AksiDhana { kode: KodeAksi; label: string; izin: NamaIzin; petunjuk: string; skemaAi: z.ZodType<Record<string, unknown>>; rujukan: { medan: string; jenis: JenisRujukan; wajib: boolean }[]; langkah(isi: Record<string, unknown>, rujukan: Record<string, string | null>): LangkahPanggil[]; tautanHasil(id: string): string }`
  - `REGISTRI: Partial<Record<KodeAksi, AksiDhana>>`. Task 3 mengisi `form.buat`; Task 6–7 mengisi sisanya.
  - `aksiUntuk(roles: RoleCode[]): AksiDhana[]`, disaring dengan `can(roles, a.izin)`.
  - `NamaIzin` = tipe nama permission yang sudah di-export `lib/auth/permissions.ts`. Bila belum di-export, export `type NamaIzin = keyof typeof AKSI`.
- Produces (`rujukan.ts`):
  - `muatRujukan(konteks: Konteks, jenis: JenisRujukan[]): Promise<Record<JenisRujukan, { id: string; nama: string }[]>>`, dalam lingkup periode aktif dan departemen/kepanitiaan pengguna, maksimal 50 per jenis.
  - `petakanRujukan(dipilih: Record<string, string | null>, aksi: AksiDhana, opsi): Record<string, string | null>`. Nama dicocokkan tanpa beda huruf besar/spasi. Bila tidak cocok atau berupa uuid mentah, hasilnya `null`.
- `form.buat`:
  - `izin: 'form.create'`.
  - `skemaAi` = `{ kategori, judul, deskripsi, struktur }` (struktur = `SkemaStruktur` dari `lib/form/skema.ts`, id bagian/pertanyaan boleh string apa pun dari AI).
  - `rujukan: [{ medan: 'kepanitiaan_id', jenis: 'kepanitiaan', wajib: false }]`.
  - `langkah` = POST `/api/form` `{kategori, kepanitiaan_id, template_id: null, judul, deskripsi}`, lalu PUT `/api/form/{id}` dengan body skema simpan form di `lib/form/service.ts` (`simpanForm`). Struktur ditulis ulang dengan id baru `crypto.randomUUID()` dan referensi `lanjut_ke` dipetakan.
  - `tautanHasil` = `/form/{id}/edit` (sesuaikan dengan rute builder yang ada).

- [ ] **Step 1: Tes yang gagal:**

```ts
it('aksiUntuk menyaring dengan can()', () => {
  expect(aksiUntuk(['ANGGOTA']).map((a) => a.kode)).toContain('form.buat');
  expect(aksiUntuk(['BPH']).map((a) => a.kode)).not.toContain('form.buat');
});
it('REGISTRI tidak pernah memuat aksi terlarang', () => {
  for (const k of Object.keys(REGISTRI)) expect(k).not.toMatch(/^(rab|lpj|nota|tor|proposal|user|pengurus|periode|backup|audit)/);
});
it('rujukan karangan AI menjadi null', () => {
  const opsi = { kepanitiaan: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', nama: 'Makrab 2026' }] };
  const a = REGISTRI['form.buat']!;
  expect(petakanRujukan({ kepanitiaan_id: 'makrab 2026' }, a, opsi as never)).toEqual({ kepanitiaan_id: 'aaaaaaaa-0000-4000-8000-000000000001' });
  expect(petakanRujukan({ kepanitiaan_id: 'Acara Fiktif' }, a, opsi as never)).toEqual({ kepanitiaan_id: null });
  expect(petakanRujukan({ kepanitiaan_id: 'aaaaaaaa-0000-4000-8000-000000000001' }, a, opsi as never)).toEqual({ kepanitiaan_id: null });
});
it('langkah form.buat lolos skema asli route', () => {
  const l = REGISTRI['form.buat']!.langkah(contohIsiForm, { kepanitiaan_id: null });
  expect(SkemaBuatForm.safeParse(l[0]!.body).success).toBe(true);
  expect(l[1]!.url).toBe('/api/form/{id}');
  expect(SkemaStruktur.safeParse((l[1]!.body as { struktur: unknown }).struktur).success).toBe(true);
});
```

  `petakanRujukan` diuji murni, jadi pindahkan ke `aksi.ts` (client-safe). `rujukan.ts` hanya berisi `muatRujukan`.

- [ ] **Step 2: Jalankan** `npx vitest run lib/dhana/__tests__/aksi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementasi** sesuai Interfaces.
- [ ] **Step 4: Jalankan.** Expected: PASS. `npm run verify`.
- [ ] **Step 5: Commit** `"Dhana: registri aksi agent dan aksi form"`.

---

### Task 4: Route `/api/dhana` menjadi agent

**Files:**
- Create: `lib/dhana/agent/susun.ts` (server-only)
- Modify: `lib/dhana/prompt.ts` (`instruksiAgent`), `app/api/dhana/route.ts`
- Test: `lib/dhana/__tests__/susun.test.ts`

**Interfaces:**
- Consumes: `uraiAmplop`, `REGISTRI`, `aksiUntuk`, `petakanRujukan`, `muatRujukan`, `tanyaAi(…, {json:true})`.
- Produces:
  - `instruksiAgent(konteks: BagianGuide[], namaPengguna: string, aksi: AksiDhana[], rujukan: Record<JenisRujukan, {nama:string}[]>): string`. Isinya instruksi sistem Task 1, lalu aturan amplop, lalu per aksi: kode, label, petunjuk, dan `z.toJSONSchema(skemaAi)`, lalu daftar NAMA rujukan (tanpa id). Isinya juga aturan: "tanya dulu bila isian wajib tidak bisa disimpulkan; maksimal 4 butir; jangan pernah menulis nama orang".
  - `interface DrafKlien { aksi: KodeAksi; label: string; ringkasan: string; isi: Record<string, unknown>; rujukan: { medan: string; jenis: JenisRujukan; wajib: boolean; terpilih: string | null; opsi: { id: string; nama: string }[] }[] }`
  - `susunDraf(amplop: Extract<Amplop,{jenis:'draf'}>, roles: RoleCode[], opsi: Record<JenisRujukan,{id:string;nama:string}[]>): { ok: true; draf: DrafKlien } | { ok: false; galat: string; terlarang?: true }`
  - Bentuk respons route: `sukses({ jenis: 'jawaban', jawaban, sumber, penyedia? } | { jenis: 'pertanyaan', pengantar, butir } | { jenis: 'draf', draf: DrafKlien })`. Field `jawaban` tetap ada untuk `jenis:'jawaban'` (kompatibel dengan panel lama).
- Perilaku route:
  - Respons AI yang gagal `uraiAmplop` atau `susunDraf` (selain terlarang) → minta ulang SEKALI dengan pesan tambahan "Balasanmu tidak sah: <galat>. Balas ulang JSON yang sah." Bila masih gagal → `jawaban` "Maaf, aku belum berhasil menyusun drafnya. Coba jelaskan lagi atau buat lewat menu." ditambah alur terkait.
  - Terlarang → `jawaban` "Itu termasuk fitur sensitif atau di luar hakmu, jadi aku tidak bisa membuatkannya. Ini langkahnya kalau mau mengerjakan sendiri:" ditambah konteks alur.

- [ ] **Step 1: Tes yang gagal** (`susun.test.ts`):

```ts
it('aksi terlarang/tak dikenal → terlarang', () => {
  expect(susunDraf({ jenis: 'draf', aksi: 'rab.buat', ringkasan: 'x', isi: {}, rujukan: {} }, ['KADEPT'], {} as never)).toMatchObject({ ok: false, terlarang: true });
});
it('isi gagal skemaAi → galat bukan terlarang', () => {
  const h = susunDraf({ jenis: 'draf', aksi: 'form.buat', ringkasan: 'x', isi: { judul: '' }, rujukan: {} }, ['KADEPT'], {} as never);
  expect(h.ok).toBe(false); expect('terlarang' in h).toBe(false);
});
it('draf sah → DrafKlien dengan opsi rujukan dan terpilih terpetakan', () => { /* isi form contoh, rujukan kepanitiaan cocok nama */ });
it('instruksiAgent tidak memuat uuid', () => {
  const s = instruksiAgent([], 'Budi', aksiUntuk(['KADEPT']), { kepanitiaan: [{ nama: 'Makrab' }] } as never);
  expect(s).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
});
```

- [ ] **Step 2: Jalankan** `npx vitest run lib/dhana/__tests__/susun.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementasi** `susun.ts`, `instruksiAgent`, dan route. Route memuat rujukan hanya untuk jenis yang dipakai `aksiUntuk(roles)`.
- [ ] **Step 4: Jalankan.** Expected: PASS. `npm run verify`.
- [ ] **Step 5: Commit** `"Dhana: route agent dengan amplop, draf, dan pengaman aksi"`.

---

### Task 5: Kartu pertanyaan, kartu pratinjau, konfirmasi, label audit

**Files:**
- Create: `components/dhana/KartuPertanyaan.tsx`, `components/dhana/KartuDraf.tsx`, `components/dhana/PratinjauForm.tsx`, `lib/dhana/agent/jalankan.ts` (client)
- Modify: `components/dhana/DhanaPanel.tsx`, `lib/db/with-audit-context.ts:123`
- Test: `lib/dhana/__tests__/jalankan.test.ts`, `lib/db/__tests__/label-ua.test.ts`, `e2e/dhana-agent.spec.ts`

**Interfaces:**
- Consumes: `DrafKlien`, `REGISTRI[kode].langkah`, `skemaAi`, `tautanHasil`.
- Produces:
  - `jalankanDraf(draf: DrafKlien, isi: Record<string, unknown>, rujukan: Record<string, string | null>, fetcher = fetch): Promise<{ ok: true; tautan: string } | { ok: false; tahap: number; pesan: string; tautanSebagian?: string }>`. Langkah:
    1. validasi `skemaAi`; gagal → `tahap: 0`, tanpa fetch;
    2. rujukan wajib yang null → `tahap: 0` "Pilih <label> dulu.";
    3. jalankan langkah berurutan dengan header `X-Via: dhana` dan `Content-Type: application/json`;
    4. ganti `{id}` dengan id dari langkah sebelumnya;
    5. respons `ok:false` → `pesan = error.message`, dan `tautanSebagian` bila langkah > 0 sudah berhasil.
  - `labelUserAgent(req: Request): string` (export dari `with-audit-context.ts`) = UA + `' (via Dhana)'` bila `x-via === 'dhana'`.
- Testid:
  - `dhana-kartu-tanya`, `dhana-tanya-<id>`, `dhana-tanya-kirim`, `dhana-tanya-lewati`;
  - `dhana-kartu-draf`, `dhana-draf-medan-<medan>`, `dhana-draf-rujukan-<medan>`, `dhana-draf-konfirmasi`, `dhana-draf-batal`, `dhana-draf-hasil`, `dhana-draf-galat`.
- Jawaban kartu dikirim sebagai pesan pengguna: `"Jawaban:\n- <tanya>: <jawaban>\n…"`.
- Visual mengikuti skill `hmif-design-linear`.

- [ ] **Step 1: Tes yang gagal:**

```ts
// jalankan.test.ts
it('isi tidak sah → tahap 0 tanpa fetch', async () => {
  const f = vi.fn();
  expect(await jalankanDraf(drafForm, { ...isiForm, judul: '' }, {}, f)).toMatchObject({ ok: false, tahap: 0 });
  expect(f).not.toHaveBeenCalled();
});
it('langkah 2 gagal → pesan + tautanSebagian ke builder', async () => {
  const f = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, data: { id: 'F1' } })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: { code: 'X', message: 'gagal simpan' } }), { status: 422 }));
  const h = await jalankanDraf(drafForm, isiForm, { kepanitiaan_id: null }, f);
  expect(h).toMatchObject({ ok: false, tahap: 1, pesan: 'gagal simpan' });
  expect((h as { tautanSebagian: string }).tautanSebagian).toContain('F1');
  expect(f.mock.calls[1]![0]).toBe('/api/form/F1');
  expect(f.mock.calls[0]![1].headers['X-Via']).toBe('dhana');
});
// label-ua.test.ts
it('menambah (via Dhana) hanya dengan header x-via', () => {
  expect(labelUserAgent(new Request('http://x', { headers: { 'user-agent': 'UA', 'x-via': 'dhana' } }))).toBe('UA (via Dhana)');
  expect(labelUserAgent(new Request('http://x', { headers: { 'user-agent': 'UA' } }))).toBe('UA');
});
```

  `e2e/dhana-agent.spec.ts` dijalankan dengan server `DHANA_PENYEDIA=palsu` di `hmif_uji`:
  - Kadept mengetik "bikin form pendaftaran studi banding" → `dhana-kartu-tanya` tampil → jawab → `dhana-kartu-draf` tampil.
  - `dhana-draf-batal` → tidak ada form baru (hitung via `GET /api/form`).
  - Ulangi → `dhana-draf-konfirmasi` → `dhana-draf-hasil` tampil, form berjudul "Pendaftaran Studi Banding" berstatus DRAF, dan baris `audit_log` terbarunya ber-`user_agent` diakhiri " (via Dhana)".
  - "draf rab" → jawaban penolakan, tidak ada kartu draf.

- [ ] **Step 2: Jalankan** `npx vitest run lib/dhana/__tests__/jalankan.test.ts lib/db/__tests__/label-ua.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementasi** komponen dan helper. `withAuditContext` memakai `labelUserAgent(req)`. Panel merender kartu sesuai `jenis`. `PratinjauForm` mengedit/menghapus pertanyaan per butir, sedangkan aksi lain memakai pratinjau medan generik (teks, tanggal, enum → select, rujukan → select dari `opsi`). Tambah `DHANA_PENYEDIA=palsu` ke `.claude/dev-uji.cmd` khusus e2e ini (atau env di config Playwright untuk server uji).
- [ ] **Step 4: Jalankan** unit (PASS), `npm run verify`, lalu `npm run uji -- npm run test:e2e -- dhana-agent` (PASS).
- [ ] **Step 5: Commit** `"Dhana: kartu pertanyaan, pratinjau draf, konfirmasi lewat API, label audit"`.

---

### Task 6: Aksi proker, kanban, kendala, gantt

**Files:**
- Create: `lib/dhana/agent/aksi/proker.ts`, `kanban.ts`, `kendala.ts`, `gantt.ts`
- Modify: `lib/dhana/agent/aksi.ts` (daftarkan), `lib/dhana/agent/rujukan.ts` (jenis yang dibutuhkan)
- Test: `lib/dhana/__tests__/aksi.test.ts` (tambah)

**Interfaces:**
- Tiap aksi: `skemaAi` = skema route DIKURANGI medan uuid dan medan orang (`penanggung_jawab`, `assignee_id`). `langkah` menghasilkan body yang lolos skema route.

| Kode | izin | Route | Skema asli | Rujukan |
|---|---|---|---|---|
| `proker.buat` | `proker.create` | POST `/api/proker` | `SkemaProker` (`lib/proker/schema.ts`) | `departemen_id` (wajib) |
| `kanban.buat` | `kanban.create` | POST `/api/kanban` | `SkemaBuatKartu` | sesuai skema (proker/departemen) |
| `kendala.buat` | `kendala.create` | POST `/api/kendala` | `SkemaKendalaBaru` | `proker_id` (opsional) |
| `gantt.task` | `gantt.create` | POST `/api/gantt/{chartId}` | `SkemaTaskBaru` | `chartId` jenis `chart_gantt` (wajib, dipakai di URL) |

- Nama izin di atas harus ada di `AKSI` `permissions.ts`; pakai nama yang ada bila berbeda ejaan.
- Proker selalu DRAFT, karena `buatProker` sudah membuatnya begitu. `petunjuk` menyebut bahwa proker tetap harus diajukan dan disetujui.

- [ ] **Step 1: Tes yang gagal:** satu `it` per kode. `langkah(contohIsi, contohRujukan)[0].body` lolos skema asli. `skemaAi` menolak isian berisi `assignee_id`/`penanggung_jawab` (strict) atau membuangnya. Untuk `aksiUntuk(['ANGGOTA'])`: memuat `kanban.buat` dan `kendala.buat`, tidak memuat `proker.buat`.
- [ ] **Step 2: Jalankan** `npx vitest run lib/dhana/__tests__/aksi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan.** Expected: PASS. `npm run verify`. Lalu uji manual di server uji: 1 draf per aksi lewat penyedia palsu yang diperluas, atau Gemini asli di `hmif_uji`.
- [ ] **Step 5: Commit** `"Dhana: aksi proker, kanban, kendala, gantt"`.

---

### Task 7: Aksi notulensi, lomba, surat, ruangan

**Files:**
- Create: `lib/dhana/agent/aksi/notulensi.ts`, `lomba.ts`, `surat.ts`, `ruangan.ts`
- Modify: `lib/dhana/agent/aksi.ts`, `lib/dhana/agent/rujukan.ts`
- Test: `lib/dhana/__tests__/aksi.test.ts` (tambah)

| Kode | izin | Route | Skema asli | Catatan |
|---|---|---|---|---|
| `notulensi.buat` | `notulensi.create` | POST `/api/notulensi` | `SkemaBuatNotulensi` | kehadiran/peserta TIDAK diisi AI |
| `lomba.buat` | izin lomba departemen yang dipakai `app/api/lomba/route.ts` | POST `/api/lomba` | `SkemaLomba` | departemen INT/RND/MIKAT |
| `surat.draf` | `surat.create` | POST `/api/surat` (`simpanDraft`) | `SkemaDraftSurat` | hanya draf, tidak diajukan; penandatangan dipilih pengguna |
| `ruangan.booking` | `ruangan.create` | POST `/api/ruangan/booking` | `SkemaBooking` | rujukan `ruangan_id` wajib |

- [ ] **Step 1: Tes yang gagal:**
  - body lolos skema asli untuk tiap kode;
  - `aksiUntuk(['ANGGOTA'])` tidak memuat `surat.draf` dan `ruangan.booking`;
  - `aksiUntuk(['SEKUM'])` memuat keduanya.
- [ ] **Step 2: Jalankan.** Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan.** Expected: PASS. `npm run verify`.
- [ ] **Step 5: Commit** `"Dhana: aksi notulensi, lomba, draf surat, booking ruangan"`.

---

### Task 8: ADR-080, Guide, HANDOFF, rilis

**Files:**
- Create: `docs/adr/ADR-080-dhana-agent.md`
- Modify: `docs/panduan/umum.md` (bagian Dhana: apa yang bisa dibuatkan, konfirmasi, batas sensitif), `docs/ai/HANDOFF.md`

- [ ] **Step 1: Tulis ADR-080.** Isinya: keputusan pendekatan A, daftar boleh/terlarang (salin dari spec §4), privasi rujukan, label audit "(via Dhana)". ADR-080 menggantikan kalimat "tidak dapat mengubah apa pun" di ADR-060.
- [ ] **Step 2: Perbarui Guide umum dan HANDOFF** dengan keadaan dan cara menguji (`DHANA_PENYEDIA=palsu`).
- [ ] **Step 3: Verifikasi akhir:**
  - `npm run verify` → hijau;
  - `npm run uji -- npm run test:e2e -- dhana-agent` → lulus;
  - di server uji dengan Gemini asli: "ajarin saya cara bikin proker step by step" → jawaban bernomor yang menyebut menu, isian, status, dan penyetuju.
- [ ] **Step 4: Commit** `"ADR-080: Dhana agent"`, lalu push ke `main` (izin pemilik: push per task).
