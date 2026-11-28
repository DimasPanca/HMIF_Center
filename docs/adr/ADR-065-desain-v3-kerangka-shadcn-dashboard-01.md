# ADR-065 — Desain v3: kerangka shadcn `dashboard-01`, grafik, dan kalender

|                     |                                                                  |
| ------------------- | ---------------------------------------------------------------- |
| **Status**          | Diterima                                                         |
| **Tanggal**         | 2026-11-15                                                       |
| **Diputuskan oleh** | Pemilik produk (acc `docs/ai/REFERENSI_DESAIN_V3.md`, 2026-11-15) |
| **Melengkapi**      | ADR-060, ADR-061                                                 |

## Konteks

Pemilik meminta visual dan struktur seluruh halaman dirapikan dengan satu pegangan:
`docs/ai/REFERENSI_DESAIN_V3.md`. Saat acc, pemilik menetapkan tiga hal:

1. Bila suatu pola punya komponen shadcn, pakai shadcn (referensi Carbon dibuang).
2. Beranda memakai blok shadcn `dashboard-01` sebagai kerangka: `SidebarProvider`, `AppSidebar`
   varian `inset`, `SiteHeader`, `SectionCards`, `ChartAreaInteractive`, `DataTable`.
3. Gaya Linear dengan navy HMIF (ADR-060), sidebar per peran (ADR-037), dan tema ikut sistem tetap.

Blok itu membutuhkan paket yang belum ada di SYSTEM_DESIGN §2, sehingga perlu ADR sebelum dipasang.

## Keputusan

### 1. Dependency baru

| Paket | Versi | Dipakai untuk |
| --- | --- | --- |
| `recharts` | 3.8.0 (versi registry shadcn) | shadcn Chart: grafik tren di Beranda |
| `react-day-picker` | 10 | shadcn Calendar: pemilih tanggal dan jam peminjaman ruangan |
| `date-fns` | 4 | Dibutuhkan shadcn Calendar |

**Tidak ditambah:** `@dnd-kit/modifiers` (seret baris pada `DataTable` asli): daftar kerja Beranda diurutkan
server menurut urgensi, jadi menyeret baris tidak punya arti dan tidak dibuat; `vaul` (Drawer) diganti Sheet berbasis `radix-ui` yang sudah terpasang; `sonner` dan
`next-themes` diganti toast dan pengaturan tema yang sudah ada; `@tabler/icons-react` diganti
`lucide-react`. Komponen Gantt pada snippet pemilik bukan komponen resmi shadcn, jadi tampilannya dibuat
ulang di atas Gantt yang ada tanpa paket baru.

### 2. Komponen shadcn disalin dan disesuaikan, bukan ditimpa

Sumbernya registry `radix-nova` (sesuai `components.json`). Komponen baru di `components/ui/`:
`sidebar`, `separator`, `sheet`, `breadcrumb`, `dropdown-menu`, `tabs`, `toggle`, `toggle-group`,
`scroll-area`, `popover`, `kbd`, `spinner`, `empty`, `item`, `chart`, `calendar`.

Komponen yang sudah ada (`button`, `card`, `badge`, `table`, `input`, `dialog`, `select`, `toast`)
**tidak ditimpa**: dipakai 40-an berkas dan punya kontrak sendiri (prop `loading`, `tone`, uji
kontras). Yang berubah hanya gayanya, mengikuti token HMIF.

Penyesuaian yang disengaja pada `sidebar`:

- **Satu DOM untuk desktop dan HP.** Versi asli memasang sidebar HP di dalam Sheet yang baru dirender
  saat dibuka. Gate e2e (`sidebar-role`, `sidebar-tautan`, `bantuan`) membaca `sidebar-menu-*` langsung
  dari DOM, dan pergantian desktop/HP lewat JavaScript berkedip saat halaman dimuat. Jadi lebar layar
  diputuskan CSS; di HP sidebar digeser masuk dari kiri.
- **`SidebarInset` adalah `div`,** karena setiap halaman sudah merender `<main>` sendiri.
- Keadaan lipat disimpan di cookie `sidebar_state` dan dibaca layout server, supaya sidebar tidak
  berkedip dari terbuka ke terlipat setiap halaman dimuat.
- Ctrl/Cmd+B melipat sidebar, kecuali saat fokus ada di kolom isian (editor notulensi memakainya untuk
  huruf tebal).
- Menu akun (profil, keluar) pindah dari header ke kaki sidebar seperti `NavUser` di `dashboard-01`.
  `e2e/login.spec.ts` ikut disesuaikan: menu dibuka lewat `menu-pengguna`, bukan `<details>`.

### 3. Kerangka `dashboard-01` untuk semua halaman dashboard

- `--sidebar-width: calc(var(--spacing) * 72)` (288 px) dan `--header-height: calc(var(--spacing) * 12)`
  (48 px), persis kode yang dikirim pemilik.
- Sidebar varian `inset`: isi halaman menjadi satu panel bersudut 12 px di atas latar sidebar.
- Sidebar bisa dilipat menjadi ikon saja (`collapsible="icon"`), sesuai REFERENSI_DESAIN_V3 §A5.
  `dashboard-01` aslinya menyembunyikan sidebar sepenuhnya; di sini ikon tetap terlihat supaya pindah
  halaman tidak perlu membuka sidebar dulu.
- Susunan menu tetap dari `lib/navigasi/menu.ts` (ADR-037) dan hak akses tetap dari `can()`.

### 4. Pertentangan dengan DESIGN_SYSTEM (beku) yang disengaja

| DESIGN_SYSTEM / ADR-060 | Desain v3 | Alasan |
| --- | --- | --- |
| Sidebar 240 px, dilipat 56 px | 288 px, dilipat 48 px + 16 px bantalan | Ukuran `dashboard-01` yang diminta pemilik |
| Header 52 px | 48 px | Sama |
| Kartu tanpa bayangan | Panel isi (`SidebarInset`) dan kartu ringkasan memakai bayangan sangat tipis | Bagian dari tampilan `inset`; elemen lain tetap tanpa bayangan |
| Gradien dilarang untuk kartu | Kartu ringkasan Beranda memakai gradien 5% warna primer | Ciri `SectionCards`; hanya di kartu ringkasan |

## Konsekuensi

- Test id kerangka tidak berubah: `app-shell`, `sidebar-root`, `sidebar-menu-<slug>` (tetap tautan
  dengan `data-mode`), `sidebar-sub-<id>`, `sidebar-bantuan-*`, `dhana-buka`, `dhana-buka-hp`, dan
  tombol HP bernama "Buka navigasi".
- Uji kontras `a11y-kontras` tetap wajib lulus; token baru ikut diaudit.
- Bundle bertambah oleh `recharts` (hanya dimuat di halaman yang menampilkan grafik) dan
  `react-day-picker` (hanya di dialog kalender).
- Fitur khusus departemen (`docs/ai/FITUR_DEPARTEMEN.md`) dibangun di atas kerangka ini.
