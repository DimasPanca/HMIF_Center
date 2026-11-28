# ADR-071 — Fitur Departemen Riset and Development

|                     |                                                         |
| ------------------- | ------------------------------------------------------- |
| **Status**          | Diterima                                                |
| **Tanggal**         | 2026-11-28                                              |
| **Diputuskan oleh** | Pemilik produk (`docs/ai/FITUR_DEPARTEMEN.md` § RnD)    |
| **Melengkapi**      | ADR-066 (Ruang Departemen, tabel `lomba`), ADR-070 (RSS) |

## Keputusan

1. **Ruang RnD** (`/ruang/riset`), tiga tab. Baca: pengurus RnD, Ketua, Wakil. Tulis: pengurus RnD.
   - **Mentoring Lomba:** kartu "lomba mentoring bulan ini" (pembimbing, jumlah tim, status Dipilih → Berjalan
     → Selesai/Batal, hasil), daftar kandidat, dan riwayat per bulan.
     - Kandidat = lomba `AKADEMIK` periode aktif (tabel bersama Internal), tenggat minimal H-15, belum dipilih.
       Lomba dari penyelenggara tepercaya dan bertema hackathon/ML/AI/web didahulukan dan diberi lencana.
     - **Satu lomba per bulan** (indeks unik, yang batal tidak dihitung) dan **H-15** dicek di aplikasi
       (`bolehDipilihMentoring`) serta trigger database `fn_mentoring_h15` (zona Asia/Jakarta). Lomba
       non-akademik ditolak.
     - RnD bisa menambah lomba langsung dari tab ini (form lomba yang sama dengan Internal).
   - **Topik FGD:** umpan berita teknologi (sumber yang sama dengan Kominfo) dengan saring tema (AI & etika,
     keamanan & privasi, kebijakan digital, industri & karier, developer). Berita bisa diusulkan jadi topik;
     papan Usulan → Dipilih → Terlaksana (wajib tanggal) dengan pemantik dan hasil diskusi.
   - **Penyelenggara Tepercaya:** daftar yang bisa diedit (nama, kata kunci, bidang, situs, catatan), dibaca semua
     pengurus. Isian awal 11 penyelenggara (Gemastik, KMIPN, COMPFEST, Hology, Arkavidia, Joints, Technocorner,
     Find IT!, INC, Data Slayer, hackathon umum) **tanpa situs**: situs diisi RnD dari halaman resmi terbaru
     supaya tidak ada tautan karangan.
2. Akun uji keenam departemen kini dibuat skrip repo `scripts/seed-akun-departemen.ts`
   (`npm run uji -- npm run seed:akun-departemen`), dijaga `tolakBilaProduksi`.

## Konsekuensi

- Migrasi 060 belum diterapkan ke produksi; butuh izin pemilik bersama 055–059.
- Pencarian otomatis lomba dari situs penyelenggara (Radar) belum dibuat; kandidat masih dari isian manual.
