# ADR-074 — "Lagi tren" untuk ide konten Kominfo

|                     |                                                                                 |
| ------------------- | ------------------------------------------------------------------------------- |
| **Status**          | Diterima                                                                        |
| **Tanggal**         | 2026-11-30                                                                      |
| **Diputuskan oleh** | Pemilik produk ("di bagian ide konten harus bisa memberi list trending sekarang, konten trending yang seperti apa") |
| **Melengkapi**      | ADR-070 (Ruang Kominfo, umpan RSS teknologi)                                    |

## Keputusan

Tab Ide konten Ruang Kominfo mendapat tampilan pertama **Lagi tren** (`PanelTren`), tiga bagian:

1. **Topik teknologi paling ramai** — frasa (unigram/bigram tanpa kata henti) yang muncul di minimal 3
   judul berbeda dari minimal 2 media teknologi dalam 48 jam terakhir. Sumbernya umpan RSS yang sama
   dengan tab Berita teknologi (`SUMBER_TEKNO`). Murni hitungan, tanpa AI (`topikRamai`).
2. **Pencarian teratas di Indonesia** — RSS Google Trends harian `geo=ID` (judul, perkiraan jumlah
   pencarian, berita terkait). Topik politik, konflik, kematian, bencana, kriminal, hukum, SARA, dan
   konten dewasa diberi lencana **Sensitif** (`topikSensitif`) dan tidak dikirim ke AI.
3. **Ide konten dari tren** — tombol "Buat ide dari tren" (pengurus Kominfo) mengirim daftar tren yang
   tidak sensitif ke rantai AI Dhana (Gemini → Groq → OpenRouter) dan meminta 6 ide berformat JSON
   (judul, format FEED/CAROUSEL/REELS/STORY/ARTIKEL, sudut pandang untuk mahasiswa Informatika). Ide
   yang trennya tidak ada di daftar masukan atau berbau sensitif dibuang (`uraiIdeAi`), jadi AI tidak
   bisa mengarang tren.

Setiap topik dan ide bisa langsung dibuka di form Ide konten ("Jadikan ide" / "Simpan jadi ide").

## Batasan dan alasan

- Google Trends RSS tidak bisa disaring per kategori, sehingga topik teknologi dihitung dari media
  teknologi sendiri.
- Tren TikTok/Instagram tidak diambil: keduanya tidak punya sumber publik tanpa login.
- Yang dikirim ke AI hanya judul tren dan judul berita publik; tidak ada data pribadi.
- Cache: tren 30 menit, ide AI 3 jam per instans server; "Buat ulang" dibatasi 10 kali per jam per
  pengguna (`cekBatas`).
- Rute: `GET /api/departemen/kominfo/tren` (pembaca Ruang Kominfo), `POST …/tren/ide` (pengurus Kominfo).
