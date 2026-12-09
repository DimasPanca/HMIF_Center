# ADR-080 — Dhana agent: membuat draf lewat percakapan, dengan konfirmasi

|                     |                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                                          |
| **Tanggal**         | 2026-12-09                                                                                        |
| **Diputuskan oleh** | Pemilik produk (pesan 2026-12-09: "bisa buat kanban, proker, intinya semua fitur kecuali LPJ atau RAB"; "Ya, cara A") |
| **Menggantikan**    | Kalimat "tidak dapat mengubah apa pun" di ADR-060 §4                                               |
| **Menambah**        | ADR-060 (Dhana), ADR-062 (pengetahuan), ADR-063 (rantai penyedia AI)                               |
| **Spec**            | `docs/superpowers/specs/2026-12-09-dhana-agent-design.md`                                          |

## Konteks

Pengurus ingin Dhana tidak hanya menjawab, tetapi juga mengerjakan. Contohnya, Kadept mengetik
"buatkan form pendaftaran studi banding" lalu formnya jadi. Jawaban Dhana juga harus lebih rinci dan
hangat: tiap alur dijelaskan langkah demi langkah. Pemilik menetapkan tiga batas:

1. Kalau permintaan kurang jelas, Dhana bertanya dulu.
2. Tidak ada yang dibuat tanpa konfirmasi pengguna.
3. Fitur sensitif tidak boleh dibuat, misalnya RAB dan LPJ.

## Keputusan

### 1. Pendekatan A: kartu pratinjau, konfirmasi memanggil API fitur yang sudah ada

- Model membalas satu **amplop JSON** (`lib/dhana/agent/amplop.ts`) dengan salah satu jenis:
  - `jawaban`: teks;
  - `pertanyaan`: 1–4 butir pilihan atau isian;
  - `draf`: kode aksi, isi, dan nama rujukan.
- Route `/api/dhana` memeriksa amplop itu:
  - Kode aksi harus ada di registri dan boleh untuk pengguna. Kalau tidak, Dhana menolak dan
    menjelaskan alurnya.
  - Isi harus lolos `skemaAi`. Kalau tidak, Dhana diminta mengulang satu kali.
  - Nama rujukan dipetakan ke id.
- Browser menampilkan **kartu draf** yang bisa disunting. Saat pengguna menekan **Konfirmasi**, browser
  memanggil route fitur yang sudah ada (`POST /api/form`, `/api/proker`, dst.). Server Dhana tidak
  pernah menulis data.
- Akibatnya hak akses, validasi Zod (K-04), audit (K-09), dan RLS tetap lewat jalur yang sama dengan
  pemakaian manual. Tidak ada jalur tulis baru.

### 2. Yang boleh dibuat (registri `lib/dhana/agent/aksi.ts`)

| Kode | Izin | Endpoint |
|---|---|---|
| `form.buat` | `form.create` (+ ADR-038) | `POST /api/form` lalu `PUT /api/form/{id}`, berstatus DRAF |
| `proker.buat` | `proker.create` | `POST /api/proker`, berstatus DRAFT dan tetap harus diajukan serta disetujui |
| `kanban.buat` | `kanban.create` | `POST /api/kanban` |
| `kendala.buat` | `kendala.create` | `POST /api/kendala` |
| `gantt.task` | `gantt.create` | `POST /api/gantt/{chart}`: satu grup baru berisi 1–15 task |
| `notulensi.buat` | `notulensi.create` | `POST /api/notulensi`, tanpa kehadiran dan tanpa nama orang |
| `lomba.buat` | anggota INT/RND/MIKAT | `POST /api/lomba` |
| `surat.draf` | `surat.create` (Sekum) | `POST /api/surat`, hanya draf; Pengajuan, Undangan, Peminjaman, Kerja Sama |
| `ruangan.booking` | `ruangan.create` (Sekum) | `POST /api/ruangan/booking` |

Daftar ini disaring lagi per pengguna dengan `can()` dan syarat departemen (`bolehAksi`). Route fitur
tetap menjadi pemeriksa yang sesungguhnya.

**Tidak boleh, apa pun perannya:**

- RAB, LPJ, nota, keuangan, TOR, dan proposal dana.
- Akun, peran, periode, data pengurus, kontak darurat, backup, dan audit.
- Aspirasi, data mahasiswa, bakat, dan prestasi.
- Surat Keterangan Aktif, Peringatan, Keputusan, dan Piagam.
- Semua aksi menyetujui, menolak, memverifikasi, menerbitkan, mengunci, dan menghapus.

### 3. Privasi rujukan

- Model hanya melihat **nama** rujukan (departemen, proker, kepanitiaan, ruangan, chart Gantt) dalam
  lingkup pengguna. Model tidak pernah melihat id.
- Pemetaan nama ke id dilakukan di server. Nama karangan dikosongkan, lalu pengguna memilih sendiri di
  kartu.
- Medan orang tidak pernah diisi AI: penanggung jawab, assignee, PIC, pemimpin rapat, notulis, dan
  peserta. Ini menjaga aturan lama bahwa nama orang dan data pribadi tidak dikirim ke AI.

### 4. Label audit "(via Dhana)"

Setiap panggilan dari kartu draf membawa header `X-Via: dhana`. `withAuditContext` lalu menambahkan
" (via Dhana)" pada `user_agent` di `audit_log` (`labelUserAgent`). Dengan begitu, Admin bisa
membedakan perubahan lewat Dhana tanpa skema audit baru.

### 5. Jawaban rinci dan rantai penyedia

- Buku alur per fitur (`docs/pengetahuan/alur/*.md`) masuk konteks untuk pertanyaan "cara …".
- `MAKS_TOKEN` 2048.
- Rantai penyedia sekarang: Gemini → Groq → Cloudflare Workers AI → SambaNova → OpenRouter → NVIDIA.
  Mode JSON dipakai bila penyedianya mendukung.
- Penyedia palsu (`DHANA_PENYEDIA=palsu`) hanya untuk uji e2e. Penyedia ini mati di produksi.

## Akibat

- Tidak ada migrasi dan tidak ada dependency baru.
- Menambah aksi = satu berkas di `lib/dhana/agent/aksi/` + entri registri + tes "body lolos skema
  route".
- Alur multi-langkah (form, Gantt) bisa gagal di tengah jalan. Kartu lalu menampilkan galat beserta
  tautan ke bagian yang sudah tersimpan, tanpa rollback otomatis.
- Pemeriksaan hak di route tetap otoritatif. Penyaringan di Dhana hanya mencegah tawaran yang mustahil.
