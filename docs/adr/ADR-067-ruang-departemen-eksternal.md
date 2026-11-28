# ADR-067 — Fitur Departemen Eksternal

|                     |                                                              |
| ------------------- | ------------------------------------------------------------ |
| **Status**          | Diterima                                                     |
| **Tanggal**         | 2026-11-16                                                   |
| **Diputuskan oleh** | Pemilik produk (`docs/ai/FITUR_DEPARTEMEN.md` § Eksternal)   |
| **Melengkapi**      | ADR-066 (Ruang Departemen)                                   |

## Keputusan

1. **Ruang Eksternal** (`/ruang/eksternal`), empat tab:
   - **Perusahaan:** riwayat kunjungan HMIF (lintas periode, baca saja untuk periode lalu) dengan tombol
     catat cepat Huawei Indonesia dan GDP Labs, serta tabel rekomendasi company visit dengan kolom
     contoh pemilik: Perusahaan (+lokasi), Narahubung resmi, Kampus yang pernah comvis (+tautan), Catatan.
   - **Rekomendasi Sponsor:** perusahaan hanya tampil sebagai rekomendasi bila punya **bukti kampus
     lain pernah disponsori** yang sah. Calon sponsor tanpa bukti ditahan di "Menunggu bukti".
   - **Arsip Proposal:** proposal sponsor, studi banding, company visit (PDF/DOCX ≤ 15 MB, jenis dicek
     dari isi berkas, tersimpan privat `arsip-proposal/`).
   - **Buat Proposal:** kerangka saja; generator menunggu contoh dokumen Word dari pemilik.
2. **Validator bukti** (`lib/radar/validator.ts`): server membuka tautan bukti dan mencari nama
   perusahaan **dan** nama kampus.
   - Keduanya ditemukan → `LULUS`, kutipan sumber disimpan.
   - Sumber tidak bisa dibuka otomatis (mis. diblokir Cloudflare) → `PERLU_CEK_MANUAL`; pengurus membuka
     tautannya lalu menekan "Sudah saya cek" → `TERVERIFIKASI`.
   - Sumber terbuka tetapi nama tidak tertulis → **ditolak dan tidak disimpan** (CHECK di tabel juga
     menolak status lain).
3. Narahubung hanya kontak resmi publik perusahaan (keputusan pemilik); form menyatakannya.
4. Duplikat nama dicegah dengan pembanding yang mengabaikan bentuk badan usaha ("PT", "Tbk").
5. Kolom `asal` = `KANDIDAT_AI` disiapkan untuk mesin Radar (pencarian AI) yang menyusul; semua isian
   saat ini manual.

## Konsekuensi

- Migrasi 056 belum diterapkan ke produksi; butuh izin pemilik.
- Pencarian rekomendasi perusahaan/sponsor dengan AI belum dibuat: memerlukan sumber pencarian web
  (FITUR_DEPARTEMEN.md § Mesin Radar). Validator dan kolomnya sudah siap.
