# ADR-083 — Impor caption Instagram lewat skrip lokal

- **Status:** Diterima
- **Tanggal:** 2026-12-10
- **Terkait:** ADR-073 (radar lomba, menolak scraping IG di server), ADR-082 (info lomba hybrid)

## Konteks

Sumber info lomba terbanyak bagi pengurus adalah akun Instagram @infolomba dan
@csrelatedcompetitions. ADR-073 menolak scraping Instagram dari server: perlu login, melanggar
ketentuan Instagram, dan IP server (Vercel) cepat diblokir. ADR-082 hanya membaca satu tautan per klik.

Pemilik memilih cara gratis: skrip Python di laptop pengurus memakai Instaloader, hanya membaca
**caption** postingan (poster ditunda). Pemilik menerima risikonya: Instaloader bisa kena
`LoginRequired`/429, dan laptop harus menyala saat jadwal berjalan.

## Keputusan

1. `scripts/ig-lomba/ambil_ig.py` (Python 3.10+, `instaloader`): untuk tiap akun di daftar, ambil
   paling banyak 12 postingan terbaru (≤ 45 hari), tanpa login secara bawaan. Login opsional memakai
   sesi yang dibuat pemilik sendiri lewat `instaloader --login` (skrip tidak pernah meminta atau
   menyimpan password). Tidak ada penyamaran, rotasi IP, atau upaya melewati pembatasan Instagram:
   bila ditolak, skrip berhenti dan melapor.
2. Postingan yang belum pernah dikirim (`terlihat.json` lokal) dikirim dalam kelompok 5 ke
   `POST /api/cron/lomba-ig` dengan `Authorization: Bearer ${IG_IMPOR_SECRET}`. Jalur `/api/cron` sudah
   di luar sesi (ADR-009); rahasianya terpisah dari `CRON_SECRET` dan dibandingkan *timing-safe*.
   Tanpa `IG_IMPOR_SECRET` di server, endpoint selalu menolak.
3. Server (`lib/radar/impor-ig.ts`) per postingan: lewati yang sudah ada (`validasi.pos_ig`), lewati
   caption tanpa kata kunci lomba (hemat kuota AI), baca caption dengan rantai AI Dhana
   (`instruksiEkstrak` + `rapikanDraf` dari ADR-082), lewati yang tenggatnya lewat atau namanya
   sudah ada (`kunciDuplikat`), lalu simpan sebagai `KANDIDAT_AI` berlabel
   "Otomatis · instagram @akun". Jenis lomba dari `jenisLombaDari`.
4. Pengurus tetap memutuskan seperti radar ADR-073: tandai terverifikasi atau tolak.
5. Caption adalah teks publik; tidak ada data pribadi yang dikirim ke AI.

## Akibat

- Tidak ada migrasi (status dan kolom `validasi` jsonb sudah ada).
- Dependency Python hanya untuk alat lokal di laptop, bukan bagian build aplikasi.
- Bila Instagram menutup akses anonim, pemilik bisa memakai sesi login sendiri (risiko akun diblokir
  ditanggung pemilik) atau beralih ke Instagram Graph API Business Discovery (resmi, butuh akun
  profesional + token Meta).
