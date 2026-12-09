# Dhana agent + buku alur — desain

Tanggal: 2026-12-09 · Status: menunggu persetujuan pemilik · ADR yang akan ditulis: ADR-080

## 1. Maksud

Pemilik menilai jawaban Dhana "cuek": contohnya, pertanyaan "ajarin saya cara bikin proker step by step"
hanya dijawab tiga baris. Pemilik ingin dua hal.

1. **Jawaban rinci.** Setiap alur fitur dijelaskan lengkap: menu yang dibuka, isian yang wajib diisi, siapa
   yang menyetujui, status yang akan terlihat, dan tips.
2. **Dhana sebagai agent.** Pengurus mengetik permintaan, misalnya "bikin form pendaftaran studi banding".
   Bila permintaannya kurang jelas, Dhana bertanya dulu lewat kartu pilihan. Setelah itu Dhana menyusun
   draf, dan draf baru dibuat sungguhan setelah pengguna **mengonfirmasi**. Ini berlaku untuk semua fitur
   kecuali yang sensitif.

Tujuannya, departemen bisa mengerjakan pekerjaan administrasi lebih cepat tanpa harus hafal letak menu.

## 2. Sasaran, bukan sasaran, anti-sasaran

**Sasaran tahap 1**
- Jawaban Dhana rinci dan hangat, bersumber dari "buku alur" yang ditulis dari kode yang benar-benar jalan.
- Dhana bisa **membuat hal baru** lewat prompt, dengan tiga langkah: pertanyaan bila perlu, kartu pratinjau
  yang bisa diedit, lalu konfirmasi.

**Bukan sasaran tahap 1**
- Mengubah atau menghapus data yang sudah ada, misalnya memindah kartu kanban atau memundurkan proker.
  Ini rencana tahap 2.
- Menyimpan riwayat percakapan. Percakapan tetap tidak disimpan, sama seperti sekarang.

**Anti-sasaran.** Hal berikut dianggap gagal walaupun fiturnya jalan:
- Dhana bisa membuat sesuatu yang tidak boleh dibuat oleh peran pengguna itu.
- Ada data yang tertulis tanpa konfirmasi pengguna.
- Data pribadi ikut terkirim ke AI. Yang termasuk: aspirasi, data mahasiswa, bakat, prestasi, kontak
  darurat, nomor HP, dan nama orang.
- Dhana menyentuh fitur sensitif (§4).

## 3. Kendala

- Penyedia AI gratis memakai rantai Gemini → Groq → OpenRouter (ADR-063). Kuotanya terbatas, dan
  kemampuan format JSON tiap penyedia berbeda. Karena itu batas pemakaian per pengguna dan validasi
  server wajib ada.
- Tidak boleh ada dependency baru di luar SYSTEM_DESIGN §2. Zod v4 sudah tersedia (`z.toJSONSchema`).
- K-04: draf divalidasi dengan skema Zod yang SAMA dengan yang dipakai form dan route.
- ADR-060 menyatakan Dhana tidak dapat mengubah apa pun. ADR-080 akan menggantikan bagian itu.

## 4. Batas fitur

| Boleh dibuat lewat Dhana (tahap 1) | Endpoint yang dipanggil saat konfirmasi |
|---|---|
| Form (selalu dibuat sebagai DRAF) | `POST /api/form` |
| Proker (selalu dibuat sebagai DRAFT, tetap lewat alur persetujuan) | `POST /api/proker` |
| Kartu/checklist kanban | `POST /api/kanban…` |
| Task/grup Gantt departemen | `POST /api/gantt…` |
| Kendala | `POST /api/kendala` |
| Notulensi (draf) + action item | `POST /api/notulensi` |
| Lomba departemen (INT/RND/MIKAT) | `POST /api/lomba` |
| Draf surat (hanya Sekum) | `POST /api/surat…` |
| Booking ruangan (hanya Sekum) | `POST /api/ruangan…` |

**Tidak boleh, apa pun perannya:**
- RAB, LPJ, nota/keuangan, TOR, dan proposal dana.
- Akun, peran, periode, data pengurus, kontak darurat, backup, dan audit.
- Aspirasi, data mahasiswa, bakat, dan prestasi.
- Semua aksi menyetujui, menolak, memverifikasi, menerbitkan, mengunci, dan menghapus.

Daftar "boleh" disaring lagi per pengguna memakai `can()`. Contohnya, Anggota tidak ditawari draf surat.
Pemeriksaan sesungguhnya tetap dilakukan route yang dipanggil saat konfirmasi.

## 5. Pendekatan yang dipertimbangkan

- **A. Kartu pratinjau di chat; konfirmasi memanggil API fitur yang sudah ada dari browser — DIPILIH
  pemilik.** Tidak ada jalur tulis baru, sehingga hak akses, validasi, dan audit tetap yang lama.
- **B. Membuka halaman fitur dalam keadaan terisi.** Ditolak sebagai jalur utama karena setiap halaman
  harus dirombak dan terasa lompat-lompat di HP. Satu sentuhannya tetap dipakai: setelah form dibuat,
  tautan "Buka hasilnya" langsung membawa pengguna ke form builder.
- **C. Server Dhana mengeksekusi langsung.** Ditolak karena pengecekan hak di tiap route harus
  diduplikasi, dan bila ada yang lupa, Dhana bisa melewati peran.

## 6. Rancangan

### 6.1 Buku alur (jawaban rinci)

- **Isi.** Dokumen baru `docs/pengetahuan/alur/*.md`, satu per fitur: proker, form, kanban, gantt, kendala,
  notulensi, kepanitiaan/acara, surat, SK aktif, ruangan, aset, lomba, RAB, nota, LPJ, dan profil/akun.
  Fitur sensitif tetap DIJELASKAN di sini; yang dilarang hanya membuatnya lewat Dhana.
- **Susunan tiap alur:**
  - siapa yang boleh;
  - menu → tombol;
  - isian (wajib dan opsional);
  - langkah bernomor;
  - status yang terlihat dan siapa yang menindaklanjuti;
  - kesalahan umum dan solusinya;
  - tips.
- **Sumber.** Ditulis dari kode, yaitu route, service, dan matriks izin, lalu dicocokkan dengan panduan per
  peran `docs/panduan/*.md`.
- **Cara dipakai.** `pilihKonteks` menambah korpus ketiga ini. Pertanyaan "cara/langkah/bikin/ajukan…"
  mengambil satu alur UTUH (tidak dipotong per paragraf) dengan batas sekitar 6.000 karakter.
- **Gaya jawaban.**
  - Instruksi sistem diganti dari "ringkas" menjadi "lengkap dan hangat": langkah bernomor, nama menu
    ditulis tebal, penutup "setelah ini…", dan tawaran "mau aku buatkan drafnya?" bila fiturnya termasuk
    daftar boleh.
  - `MAKS_TOKEN` naik dari 900 ke 2.048.

### 6.2 Agent

**Bentuk jawaban AI.** AI selalu membalas JSON dengan satu dari tiga `jenis`, divalidasi dengan Zod
(`lib/dhana/agent/amplop.ts`):

```
{ jenis: 'jawaban',    teks }                                   // tanya-jawab biasa (6.1)
{ jenis: 'pertanyaan', pengantar, butir: [{ id, tanya, tipe: 'satu'|'banyak'|'teks',
                                            opsi?: string[], boleh_lainnya: boolean }] }   // 1–4 butir
{ jenis: 'draf',       aksi: <kode aksi>, ringkasan, isi: {...} }
```

- **Format JSON di tiap penyedia.** Gemini memakai `responseMimeType: application/json` + `responseSchema`.
  Groq dan OpenRouter memakai `response_format: json_object`. Skema JSON dibuat dari Zod (`z.toJSONSchema`)
  dan disertakan di instruksi.
- **Bila AI salah.** JSON tidak sah atau `isi` gagal skema → diminta ulang sekali beserta pesan galatnya.
  Bila masih gagal, keluar `jawaban` berisi permintaan maaf, tanpa draf.

**Registri aksi** (`lib/dhana/agent/aksi.ts`). Satu entri per aksi berisi:
- `kode`, `label`, dan `izin` (nama permission untuk `can()`);
- `skemaAi`: versi skema yang AI boleh isi, yaitu skema asli DIKURANGI medan rujukan (uuid) dan medan orang;
- `rujukan`: daftar medan uuid beserta sumber opsinya;
- `keBody(isi, rujukanTerpilih)`: menyusun body untuk endpoint, lalu divalidasi dengan skema asli;
- `endpoint` + `metode`, serta `tautanHasil(id)`.

**Rujukan (uuid) tidak pernah dikarang AI.**
- Server ikut mengirim ke AI daftar NAMA rujukan dalam lingkup pengguna: departemen, proker, acara, dan
  ruangan. Ini nama organisasi, bukan data pribadi.
- AI memilih NAMA; server memetakannya ke id. Di kartu pratinjau, medan itu tampil sebagai dropdown yang
  bisa diganti pengguna.
- Medan orang (assignee, PIC) TIDAK dikirim ke AI. Pengguna memilihnya sendiri di dropdown pratinjau,
  yang diisi dari API yang sudah ada.

**Alur:**
1. `POST /api/dhana` menerima `{pesan, jawaban_kartu?}`. Server menyusun instruksi berisi konteks buku alur,
   daftar aksi yang boleh untuk pengguna itu, skema JSON-nya, dan daftar nama rujukan.
2. Server memvalidasi amplop. Untuk `draf`, server memeriksa bahwa aksinya ada di daftar boleh pengguna,
   mem-parse `isi` dengan `skemaAi`, memetakan nama rujukan ke id, dan menjalankan `keBody` dengan
   validasi skema asli.
3. Server mengirim ke klien `{jenis, …, draf: {aksi, body, opsiRujukan}}`. Body sudah sah, tetapi BELUM
   ditulis ke mana pun.
4. **Kartu pertanyaan** (`KartuPertanyaan.tsx`):
   - opsi berbentuk radio atau centang, plus "Lainnya" dengan isian teks;
   - tombol "Kirim jawaban" mengirim jawaban sebagai pesan pengguna berikutnya dalam bentuk teks rapi;
   - tombol "Lewati, susun saja" juga tersedia.
5. **Kartu pratinjau** (`KartuDraf.tsx`):
   - tampilan umum dibuat dari body: daftar medan yang bisa diedit, dengan tipe teks/tanggal/pilihan;
   - tampilan khusus untuk form: daftar bagian dan pertanyaan, bisa diedit atau dihapus per butir;
   - tombol **Konfirmasi & buat** memanggil `endpoint` dari browser dengan cookie sesi pengguna
     (fetch biasa), sehingga pemeriksaan hak dan audit berjalan seperti biasa;
   - bila berhasil, muncul tautan "Buka hasilnya". Bila gagal, pesan galat dari route ditampilkan di kartu.
   - tombol **Batal** juga tersedia.
6. **Penanda audit.** Klien mengirim header `X-Via: dhana`. `withAuditContext` menambahkan " (via Dhana)"
   ke `app.user_agent` bila header itu ada. Tidak ada kolom baru.

**Batas pemakaian.** Tetap 30 permintaan per jam per pengguna. Satu putaran pertanyaan, draf, lalu
perbaikan dihitung per permintaan. Bila kuota AI habis: draf tidak tersedia, dan Dhana menyarankan
membuat lewat menu sambil menautkan buku alurnya.

**Keamanan prompt:**
- Aturan sistem mendahului isi pengguna, dan isi pengguna diperlakukan sebagai data.
- Daftar aksi dan rujukan disusun server, bukan AI.
- Konfirmasi manusia + route asli adalah pengaman terakhir.

## 7. Urutan kerja (diserahkan ke rencana)

1. Buku alur + gaya jawaban + batas token. Ini langsung memperbaiki keluhan "cuek".
2. Kerangka agent: amplop, registri, rantai JSON penyedia, kartu pertanyaan, kartu pratinjau umum.
   Aksi pertama: **form** (dengan pratinjau khusus).
3. Aksi proker, kanban, kendala, gantt.
4. Aksi notulensi, lomba, surat (Sekum), ruangan (Sekum).
5. ADR-080, pembaruan Guide (bagian Dhana), dan HANDOFF.

## 8. Pengujian

- **Unit:**
  - parse amplop dan galat;
  - registri (daftar aksi per peran, bahwa rujukan tidak pernah dikirim sebagai uuid, `keBody` lolos skema
    asli untuk contoh draf tiap aksi);
  - pemilihan konteks buku alur.
- **SQL/RLS:** tidak ada perubahan skema.
- **e2e di `hmif_uji`:**
  - form lewat Dhana, dengan AI di-mock lewat penyedia palsu yang dipilih env uji: prompt → pertanyaan →
    jawab → pratinjau → konfirmasi → form DRAF ada → audit berlabel via Dhana;
  - Anggota tidak mendapat aksi surat;
  - Batal → tidak ada yang tertulis.

## 9. Keputusan yang diserahkan ke pembangun

- Bentuk visual kartu, mengikuti skill `hmif-design-linear`.
- Pemilihan kata pemicu "pertanyaan cara".
- Isi persis tiap buku alur, asalkan tetap bersumber dari kode.
- Pembagian berkas di `lib/dhana/agent/`.
