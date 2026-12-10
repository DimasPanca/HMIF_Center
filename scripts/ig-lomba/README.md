# Impor info lomba dari Instagram (ADR-083)

Skrip ini membaca **caption** postingan terbaru akun info lomba (bawaan: @infolomba dan
@csrelatedcompetitions), lalu mengirimnya ke HMIF Center. Di sana AI membaca caption itu dan
menaruhnya di tab **Lomba** sebagai temuan otomatis berlabel "Otomatis · instagram @akun".
Pengurus tetap mengecek, lalu menandai terverifikasi atau menolak.

Jalan di laptop, gratis. Laptop harus menyala dan tersambung internet saat dijalankan.

## 1. Sekali saja: siapkan rahasia impor

1. Buat rahasia acak di PowerShell:

   ```powershell
   [Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
   ```

2. Vercel → project HMIF Center → **Settings → Environment Variables** → tambah
   `IG_IMPOR_SECRET` = hasil tadi (Production). Lalu **Redeploy**.
3. Di folder ini, salin `contoh.env` menjadi `.env` dan isi `IG_IMPOR_SECRET` dengan nilai yang sama.
   `.env` tidak ikut ke git.

## 2. Sekali saja: pasang Python dan Instaloader

Butuh Python 3.10+. Dari folder ini:

```powershell
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

## 3. Jalankan

Coba dulu tanpa mengirim:

```powershell
.venv\Scripts\python ambil_ig.py --coba
```

Bila daftar caption muncul, jalankan sungguhan:

```powershell
.venv\Scripts\python ambil_ig.py
```

Postingan yang sudah dikirim dicatat di `terlihat.json`, jadi aman dijalankan berulang.

## 4. Otomatis setiap hari (Task Scheduler)

Task Scheduler → **Create Basic Task** → Daily, 08.00 →
**Program**: `<folder ini>\.venv\Scripts\python.exe` · **Arguments**: `ambil_ig.py` ·
**Start in**: `<folder ini>`.

## Bila diminta login

Instagram kadang menolak pembaca tanpa login (`LoginRequired`) atau membatasi (429). Skrip tidak
mengakali pembatasan itu; ia berhenti dan melapor. Pilihan:

- Tunggu beberapa jam lalu jalankan lagi.
- Pakai sesi login akun IG Anda sendiri: jalankan `.venv\Scripts\instaloader --login <username>`
  (Anda mengetik password sendiri di situ), lalu isi `IG_SESI=<username>` di `.env`. Risikonya
  ditanggung pemilik akun: Instagram bisa membatasi akun yang dipakai membaca otomatis, jadi lebih
  aman memakai akun cadangan.
