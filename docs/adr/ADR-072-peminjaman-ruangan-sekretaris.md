# ADR-072 — Peminjaman ruangan hanya untuk Sekretaris

|                     |                                                              |
| ------------------- | ------------------------------------------------------------ |
| **Status**          | Diterima                                                     |
| **Tanggal**         | 2026-11-30                                                   |
| **Diputuskan oleh** | Pemilik produk ("fitur peminjaman ruangan hapus aja, kecuali di sekretaris") |
| **Mengubah**        | PRD F-14.2 / matriks peran baris `ruangan`, T-108, kebijakan RLS 015b |

## Konteks

PRD F-14.2 memberi Kadept hak mencatat peminjaman (`C*`) dan Ketua, Wakil, Bendum, serta BPH hak membaca
jadwal. Dalam pemakaian, peminjaman ruangan hanya diurus Sekretaris, sehingga menu itu membingungkan peran
lain.

## Keputusan

1. Baris `ruangan` di `lib/auth/permissions.ts`: hanya **SEKUM** (dan **ADMIN** sebagai pengelola sistem)
   yang punya hak. Semua peran lain kosong, jadi menu "Peminjaman Ruangan" hilang dari sidebar mereka,
   halaman `/sekretariat/ruangan` mengembalikan 404, dan API `/api/ruangan/**` menjawab 403.
2. Migrasi `061_ruangan_sekretaris.sql` menyamakan lapis database: `booking_ruangan` hanya dibaca dan
   ditulis ADMIN/SEKUM. Tabel `ruangan` (master data tanpa jadwal) tetap terbaca semua pengguna masuk.
3. Data peminjaman yang sudah ada tidak dihapus.

## Akibat

- Dokumen PRD beku tidak diubah; ADR ini yang berlaku untuk baris `ruangan`.
- Gate e2e `peminjaman-ruangan.spec.ts` kini memeriksa bahwa Kadept dan Anggota tidak punya akses.
- Migrasi 061 perlu diterapkan ke database produksi agar lapis RLS ikut berlaku; tanpa itu lapis aplikasi
  saja yang menutupnya.
