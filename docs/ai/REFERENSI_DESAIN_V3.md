# Referensi Desain v3 HMIF Center

**Status:** DISETUJUI pemilik 2026-11-15, dengan perubahan di bawah. Disusun 2026-11-15.

Dokumen ini mengumpulkan referensi untuk merapikan visual dan struktur seluruh halaman. Setiap bagian berisi
**pola yang diusulkan** (keputusan yang akan diterapkan) dan **referensi** (tautan yang bisa dicek langsung).
Dokumen ini menjadi pegangan perombakan; dependency barunya dicatat di ADR sebelum dipasang.

**Perubahan dari pemilik saat acc (2026-11-15):**
- Referensi Carbon dibuang karena terlalu kaku. Bila ada komponen shadcn untuk suatu pola, pakai shadcn.
- Beranda memakai blok shadcn `dashboard-01` apa adanya sebagai kerangka (lihat B6).
- Usulan pemilik sebelumnya ikut disetujui: tampilan Gantt dari snippet pemilik dan pemilih tanggal-jam dalam
  dialog untuk kalender (lihat B11).

**Yang tidak berubah:** gaya Linear dengan warna navy HMIF (ADR-060), tema mengikuti sistem, komponen shadcn
versi Radix (`radix-nova`), huruf Inter dan JetBrains Mono, menu sidebar per peran.

---

## A. Fondasi (berlaku di semua halaman)

### A1. Tipografi dan kepadatan

Pola yang diusulkan:
- Tetap Inter. Judul memakai varian optis *display* Inter, isi memakai Inter biasa, seperti yang dilakukan Linear
  pada redesain mereka.
- Skala tetap: label 12 px, isi tabel 13 px, isi teks 14 px, judul bagian 16 px, judul halaman 24 px.
- Baris tabel 36 sampai 40 px, item sidebar 32 px. Padat tapi tetap mudah diklik.
- Angka selalu `tabular-nums` (sudah dipakai).

Referensi:
- [Linear: How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui)
- [Linear changelog: New Linear UI](https://linear.app/changelog/2024-03-20-new-linear-ui)
- [Vercel Geist Design System](https://vercel.com/geist) dan [Geist Font](https://vercel.com/geist/font)

### A2. Tabel data

Pola yang diusulkan:
- Satu baris alat di atas tabel: kolom cari, tombol filter (popover), pilihan tampilan, aksi utama di kanan.
- Angka uang rata kanan, kolom status memakai badge, baris total untuk tabel keuangan.
- Klik baris membuka detail. Untuk daftar yang sering dibuka bergantian (kanban, approval), detail muncul di
  panel samping.
- Aksi massal muncul hanya saat ada baris yang dicentang.
- Komponen: shadcn Data Table di atas `@tanstack/react-table` (sudah terpasang).

Referensi:
- [Pencil & Paper: Enterprise Data Tables UX](https://www.pencilandpaper.io/articles/ux-pattern-analysis-enterprise-data-tables)
- [Data table UI design reference guide 2026](https://www.setproduct.com/blog/data-table-ui-design)
- [Stephanie Walter: resources for complex data tables](https://stephaniewalter.design/blog/essential-resources-design-complex-data-tables)
- [shadcn/ui Data Table](https://ui.shadcn.com/docs/components/data-table)

### A3. Status dan alur persetujuan

Pola yang diusulkan:
- Satu set status untuk semua modul, selalu ikon dan teks (tidak hanya warna):
  Draf (abu), Menunggu (kuning), Perlu revisi (oranye), Disetujui atau Terbit (hijau), Ditolak atau Dibatalkan
  (merah), Berjalan (biru HMIF), Selesai (hijau tua).
- Status memakai shadcn Badge versi `outline` dengan ikon di depan, seperti kolom Status di tabel `dashboard-01`
  (komponen `status-pill` yang ada disesuaikan ke gaya ini).
- Riwayat persetujuan ditampilkan sebagai garis waktu vertikal (siapa, kapan, keputusan, catatan), disusun dari
  shadcn Item dan Separator.
- Persetujuan bertingkat (misalnya Bendum lalu Ketua) ditampilkan sebagai bar bersegmen, satu segmen per penyetuju.

Referensi:
- [shadcn/ui Badge](https://ui.shadcn.com/docs/components/badge)
- [shadcn/ui Item](https://ui.shadcn.com/docs/components/item)
- [shadcn/ui Blocks: dashboard-01, kolom Status](https://ui.shadcn.com/blocks)
- [Circularo: status bar per penanda tangan](https://help.circularo.com/en/status-overview) (ide bar bersegmen)

### A4. Keadaan kosong, memuat, galat

Pola yang diusulkan (prioritas tinggi, karena database baru dibersihkan dan hampir semua halaman masih kosong):
- Keadaan kosong menggantikan elemen yang biasanya tampil, dengan tiga jenis:
  belum ada data (ajakan bertindak bila peran boleh membuat), hasil filter kosong (tombol reset filter),
  tidak punya akses (penjelasan singkat).
- Memuat memakai *skeleton* yang bentuknya sama dengan isi aslinya, bukan spinner layar penuh. Spinner hanya
  di dalam tombol.
- Galat memakai kalimat biasa dan tombol coba lagi.
- Komponen: shadcn Empty (menggantikan `empty-state` yang ada), Skeleton, Spinner.

Referensi:
- [shadcn/ui Empty](https://ui.shadcn.com/docs/components/empty)
- [shadcn/ui Skeleton](https://ui.shadcn.com/docs/components/skeleton) dan [Spinner](https://ui.shadcn.com/docs/components/spinner)
- [eBay Playbook: Empty states](https://playbook.ebay.com/design-system/patterns/empty-states) (panduan penulisan teks)

### A5. Navigasi

Pola yang diusulkan:
- Sidebar tetap per peran, berkelompok, padat, bisa dilipat menjadi ikon saja.
- Kepala halaman seragam di semua halaman: breadcrumb, judul, deskripsi satu baris, aksi utama di kanan,
  tab di bawahnya bila perlu.
- Cmd-K: saat kosong menampilkan halaman terakhir dibuka dan aksi umum; saat tidak ditemukan menawarkan langkah
  berikutnya. Pintasan keyboard ditampilkan dengan shadcn Kbd.
- Komponen: shadcn Sidebar varian `inset` dan Breadcrumb, mengikuti kerangka `dashboard-01`.

Referensi:
- [shadcn/ui Sidebar](https://ui.shadcn.com/docs/components/sidebar) dan [Breadcrumb](https://ui.shadcn.com/docs/components/breadcrumb)
- [shadcn/ui Blocks: dashboard-01 dan sidebar-07](https://ui.shadcn.com/blocks)
- [SaaSUI: Search & command palette UX patterns](https://www.saasui.design/blog/saas-search-command-palette-ux-patterns)
- [Linear: redesain sidebar, tab, dan header](https://linear.app/now/how-we-redesigned-the-linear-ui)

---

## B. Halaman inti

### B6. Beranda (per peran)

Kerangka = blok shadcn `dashboard-01` sesuai kode yang dikirim pemilik: `SidebarProvider` dengan
`--sidebar-width: calc(var(--spacing) * 72)` dan `--header-height: calc(var(--spacing) * 12)`, `AppSidebar`
varian `inset`, lalu `SiteHeader`, `SectionCards`, `ChartAreaInteractive`, dan `DataTable` di dalam
`SidebarInset`. Kerangka yang sama dipakai semua halaman dashboard; isi menu sidebar tetap per peran.

Isi tiap bagian diganti data asli per peran (`SectionCards` = angka ringkasan, `ChartAreaInteractive` = tren,
`DataTable` = daftar kerja):
- **Anggota:** Tugas saya, tenggat terdekat, kendala yang ditugaskan.
- **Kadept:** ditambah progres proker departemen dan approval yang menunggu.
- **Ketua, Wakil, Sekum, Bendum:** antrean persetujuan di paling atas.
- **Admin:** kesehatan sistem, pengguna, backup, audit log terbaru.
- Prinsip: tugas dulu, statistik kemudian. Kalender bersama tetap di bawah panel peran (keputusan ADR-039).

Referensi:
- [shadcn/ui Blocks: dashboard-01](https://ui.shadcn.com/blocks)
- [Linear: Inbox dan My Issues](https://www.morgen.so/blog-posts/how-to-use-linear-setup-best-practices-and-hidden-features)
- [Muzli: 50 dashboard terbaik 2026](https://muz.li/blog/best-dashboard-design-examples-inspirations-for-2026/)

### B7. Proker (daftar, wizard, detail, approval)

Pola yang diusulkan:
- **Wizard:** daftar langkah di samping, simpan draf otomatis, langkah tinjau sebelum kirim.
- **Approval:** antrean seperti kotak masuk; klik membuka detail di kanan; tombol Setujui, Minta revisi,
  Tolak selalu terlihat di bawah.
- **Detail:** tab Ringkasan, Jadwal, Dokumen, Riwayat.

Referensi:
- [PatternFly: Wizard design guidelines](https://www.patternfly.org/components/wizard/design-guidelines)
- [Linear: Project overview](https://linear.app/docs/project-overview)

### B8. Acara (4 fase, jalur dokumen, TOR, proposal, LPJ)

Pola yang diusulkan:
- Halaman ringkasan acara seperti *project overview* Linear: ringkasan, penanggung jawab, fase dengan progres,
  dokumen terkait, catatan perkembangan.
- Empat fase (ADR-039) tampil sebagai *milestone* dengan bar progres; jalur dokumen sebagai daftar periksa
  bertanda status.

Referensi:
- [Linear: Project overview](https://linear.app/docs/project-overview)
- [Linear: Project milestones](https://linear.app/changelog/project-milestones)
- [Linear: Project progress reports](https://linear.app/changelog/2023-08-16-project-progress-reports)

### B9. Keuangan (RAB, nota, verifikasi)

Pola yang diusulkan:
- **Kartu ringkasan:** anggaran, realisasi, selisih, persen terserap.
- **Tabel RAB:** angka rata kanan, kolom selisih disorot, baris total, label hemat atau lebih anggaran.
- **Verifikasi nota:** dua panel, gambar struk di kiri, data dan tombol aksi di kanan. Nota yang sesuai aturan
  lewat jalur cepat, yang janggal (melebihi anggaran, di luar RAB) ditandai untuk ditinjau.
- **Galeri nota:** thumbnail dengan badge status.

Referensi:
- [Ramp: Expense management](https://ramp.com/expense-management) dan [Ramp: Receipt automation](https://ramp.com/receipt-automation)
- [Metabase: Budget vs actuals dashboard](https://www.metabase.com/dashboards/budget-vs-actuals)
- [Deckary: Budget table template](https://deckary.com/template/budget-table)

### B10. Surat (arsip, buat, approval, SK Aktif, massal)

Pola yang diusulkan:
- Daftar surat dengan tab status (Draf, Menunggu, Terbit, Ditolak) dan filter.
- Setiap baris menampilkan progres persetujuan (bar bersegmen per penyetuju).
- Halaman detail: pratinjau surat besar di kiri, data surat dan riwayat di kanan.

Referensi:
- [Circularo: Status overview](https://help.circularo.com/en/status-overview)
- [SignNow: Dashboard overview](https://www.signnow.com/capabilities/dashboard-overview)
- [Inkit: Digital signature dashboard](https://docs.inkit.com/docs/using-the-digital-dignature-dashboard)

### B11. Gantt dan kalender

Pola yang diusulkan:
- **Gantt:** tampilan dari snippet pilihan pemilik (kartu, bar dengan isian progres, panah dependensi, garis hari
  ini, milestone wajik, tooltip, *skeleton* saat memuat) diterapkan di atas Gantt yang ada, sehingga editor,
  realtime, ekspor, dan versi HP tetap berfungsi.
- **Kalender:** snippet pemilik (pemilih tanggal lalu jam dalam Dialog) untuk peminjaman ruangan, memakai
  shadcn Calendar dan ScrollArea versi Radix (prop `render=` dari snippet Base UI diganti `asChild`), format
  24 jam, slot yang bentrok ditandai dari data peminjaman.

Referensi:
- [shadcn.io: Gantt chart examples](https://www.shadcn.io/gantt-chart-examples)
- [21st.dev: Gantt chart](https://21st.dev/community/components/klyv-ui/gantt-chart/default)
- [TeamGantt: Guide to Gantt charts](https://www.teamgantt.com/guide-to-gantt-charts)
- [shadcn/ui Calendar (Radix)](https://ui.shadcn.com/docs/components/radix/calendar)

### B12. Kanban, kendala, notulensi

Pola yang diusulkan:
- **Kanban:** klik kartu membuka panel samping (*peek*) tanpa pindah halaman.
- **Kendala:** thread seperti issue GitHub, komentar dan perubahan status dalam satu garis waktu.
- **Notulensi:** daftar hadir, keputusan, action item dengan penanggung jawab dan tenggat yang bisa dijadikan
  kartu Kanban sekali klik.

Referensi:
- [Linear: Board layout](https://linear.app/docs/board-layout) dan [Linear: Peek preview](https://linear.app/docs/peek)
- [GitHub Primer: Timeline](https://primer.style/components/timeline)
- [Notion: AI Meeting Notes](https://www.notion.com/product/try-ai-meeting-notes)
- [Granola: Meeting action items](https://www.granola.ai/blog/meeting-action-items-ai-extraction)

---

## C. Halaman pendukung

### C13. Formulir, Guide, Dhana, Lapor bug

Pola yang diusulkan:
- **Form builder:** editor berbasis blok; halaman isi publik satu kolom yang bersih.
- **Guide:** kolom cari besar di atas, navigasi kiri, isi di tengah, daftar isi di kanan.
- **Dhana:** panel samping yang bisa dilipat agar tidak memakan layar, sumber jawaban ditampilkan.
- **Lapor bug:** formulir singkat dengan unggah tangkapan layar.

Referensi:
- [Tally](https://tally.so)
- [Stripe Docs](https://docs.stripe.com)
- [HeroThemes: Help center examples](https://herothemes.com/blog/help-center-examples/)
- [Notion: Sidebar dan AI chat](https://www.notion.com/help/sidebar)
- [Lazarev: 33 chatbot UI examples](https://www.lazarev.agency/articles/chatbot-ui-examples)

### C14. Admin (pengguna, periode, backup, audit log)

Pola yang diusulkan:
- **Pengguna:** tab Anggota dan Undangan, tabel dengan badge peran dan status, filter peran, dialog undang
  dengan pilihan peran.
- **Audit log:** tabel waktu, pelaku, aksi, objek; filter rentang waktu dan pelaku; ekspor CSV.
- **Backup:** riwayat dengan status dan ukuran; restore dengan konfirmasi mengetik nama sistem (sudah ada).

Referensi:
- [SaaSFrame: Roles & permissions patterns](https://www.saasframe.io/patterns/roles-permissions)
- [shadcnblocks: Members table with filters](https://www.shadcnblocks.com/block/settings-members1)
- [WorkOS: Audit Logs](https://workos.com/audit-logs)

---

## D. HP, tema gelap, aksesibilitas

Pola yang diusulkan:
- Tabel berubah menjadi kartu label dan nilai di layar sempit. Tabel yang perlu dibandingkan antarbaris
  (RAB) tetap tabel dengan geser horizontal dan kolom pertama lengket.
- Tidak boleh ada geser horizontal satu halaman penuh.
- Tema gelap memakai token sendiri dan dicek kontrasnya (gerbang `a11y-kontras` yang sudah ada).

Referensi:
- [W3C WAI: Responsive data tables](https://w3c.github.io/wai-mobile-intro/mobile/responsive-tables)
- [Storm UI: Table with responsive card layout](https://storm-ui-patterns.netlify.app/patterns/table-responsive)
- [web.dev: UI patterns](https://web.dev/learn/design/ui-patterns)

---

## Dependency baru (butuh ADR sebelum dipasang)

Dicek dari registry shadcn `radix-nova` (2026-11-15):

| Paket | Untuk | Catatan |
|---|---|---|
| `recharts` | shadcn Chart (`ChartAreaInteractive` di `dashboard-01`) | Registry memakai `recharts@3.8.0` |
| `@dnd-kit/modifiers` | Seret baris di `DataTable` `dashboard-01` | `@dnd-kit/core`, `sortable`, `utilities` sudah terpasang |
| `react-day-picker`, `date-fns` | shadcn Calendar (kalender peminjaman ruangan) | |
| Komponen Gantt dari snippet | Gantt | Bukan komponen resmi shadcn; tampilannya dibuat ulang di atas Gantt yang ada |

Tidak ditambah: `vaul` (Drawer) diganti Sheet yang sudah memakai `radix-ui`; `sonner` dan `next-themes`
diganti toast dan pengaturan tema yang sudah ada. `@tanstack/react-table`, `zod`, dan `radix-ui` sudah
terpasang.

## Urutan kerja yang diusulkan

1. Fondasi A1 sampai A5.
2. Beranda (B6).
3. Proker dan Acara (B7, B8).
4. Keuangan dan Surat (B9, B10).
5. Gantt, kalender, kanban, kendala, notulensi (B11, B12).
6. Halaman pendukung dan admin (C13, C14), lalu pemeriksaan HP dan tema gelap (D).

Setiap tahap diperiksa dengan `npm run verify` dan tangkapan layar di 1440, 768, dan 390 px. Tes e2e tidak
dijalankan karena database sekarang berisi data aktual.

## Checklist acc pemilik

- [x] A. Fondasi (A1 sampai A5), tanpa Carbon
- [x] B. Halaman inti (B6 sampai B12), Beranda memakai `dashboard-01`
- [x] C. Halaman pendukung (C13, C14)
- [x] D. HP, tema gelap, aksesibilitas
- [ ] Dependency baru: dicatat di ADR saat fondasi mulai dikerjakan
- [x] Urutan kerja; fitur khusus departemen menyusul sesudah fondasi visual
