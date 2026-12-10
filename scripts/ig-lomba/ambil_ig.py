"""
Ambil caption postingan Instagram akun info lomba, kirim ke HMIF Center (ADR-083).

Jalan di laptop (bukan server). Hanya membaca CAPTION postingan publik terbaru; poster tidak diunduh.
HMIF Center membaca caption itu dengan AI lalu menaruhnya di tab Lomba sebagai temuan otomatis
("Otomatis · instagram @akun") untuk dicek pengurus.

Pemakaian (dari folder ini, setelah mengisi .env; lihat README.md):
    python ambil_ig.py            ambil + kirim
    python ambil_ig.py --coba     ambil saja, tampilkan ringkasan, TIDAK mengirim

Skrip tidak mencoba melewati pembatasan Instagram. Bila Instagram menolak (LoginRequired / 429),
skrip berhenti untuk akun itu dan melapor; coba lagi lain waktu.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

FOLDER = Path(__file__).resolve().parent
BERKAS_TERLIHAT = FOLDER / "terlihat.json"
MAKS_UMUR_HARI = 45
PER_KIRIM = 8


def baca_env(wajib: bool) -> dict[str, str]:
    env: dict[str, str] = {}
    berkas = FOLDER / ".env"
    if not berkas.exists():
        if not wajib:
            return env
        sys.exit("Berkas .env belum ada. Salin contoh.env menjadi .env lalu isi (lihat README.md).")
    for baris in berkas.read_text(encoding="utf-8").splitlines():
        baris = baris.strip()
        if not baris or baris.startswith("#") or "=" not in baris:
            continue
        k, v = baris.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def muat_terlihat() -> list[str]:
    try:
        return json.loads(BERKAS_TERLIHAT.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def simpan_terlihat(kode: list[str]) -> None:
    BERKAS_TERLIHAT.write_text(json.dumps(kode[-3000:]), encoding="utf-8")


def ambil_akun(L, akun: str, maks: int) -> list[dict]:
    import instaloader

    batas = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=MAKS_UMUR_HARI)
    hasil: list[dict] = []
    try:
        profil = instaloader.Profile.from_username(L.context, akun)
        for i, post in enumerate(profil.get_posts()):
            if i >= maks * 2 or len(hasil) >= maks:
                break
            waktu = post.date_utc.replace(tzinfo=dt.timezone.utc)
            if waktu < batas:
                continue  # postingan tersemat yang lama: lewati, lanjut ke berikutnya
            hasil.append(
                {
                    "akun": akun.lower(),
                    "kode": post.shortcode,
                    "caption": (post.caption or "")[:5000],
                    "waktu": waktu.isoformat().replace("+00:00", "Z"),
                }
            )
    except instaloader.exceptions.ProfileNotExistsException:
        print(f"  @{akun}: akun tidak ditemukan.")
    except instaloader.exceptions.LoginRequiredException:
        print(f"  @{akun}: Instagram meminta login. Lihat README bagian 'Bila diminta login'.")
    except instaloader.exceptions.ConnectionException as e:
        print(f"  @{akun}: ditolak Instagram ({str(e)[:120]}). Coba lagi beberapa jam lagi.")
    return hasil


def kirim(url: str, rahasia: str, pos: list[dict]) -> dict | None:
    req = urllib.request.Request(
        url.rstrip("/") + "/api/cron/lomba-ig",
        data=json.dumps({"pos": pos}).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {rahasia}",
            "User-Agent": "HMIF-Center-IG-Lomba/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=150) as r:
            return json.loads(r.read().decode("utf-8")).get("data")
    except urllib.error.HTTPError as e:
        try:
            pesan = json.loads(e.read().decode("utf-8"))["error"]["message"]
        except Exception:  # noqa: BLE001 - pesan galat sebisanya
            pesan = str(e)
        print(f"  HMIF Center menolak ({e.code}): {pesan}")
    except urllib.error.URLError as e:
        print(f"  Tidak dapat menghubungi HMIF Center: {e.reason}")
    return None


def main() -> None:
    ap = argparse.ArgumentParser(description="Ambil caption IG info lomba → HMIF Center")
    ap.add_argument("--coba", action="store_true", help="ambil saja, jangan kirim")
    ap.add_argument("--maks", type=int, default=12, help="postingan terbaru per akun (bawaan 12)")
    arg = ap.parse_args()

    try:
        import instaloader
    except ImportError:
        sys.exit("Instaloader belum terpasang. Jalankan: pip install -r requirements.txt")

    env = baca_env(wajib=not arg.coba)
    akun_daftar = [a.strip().lstrip("@") for a in env.get("IG_AKUN", "infolomba,csrelatedcompetitions").split(",") if a.strip()]
    url, rahasia = env.get("HMIF_URL", ""), env.get("IG_IMPOR_SECRET", "")
    if not arg.coba and (not url or not rahasia):
        sys.exit("Isi HMIF_URL dan IG_IMPOR_SECRET di .env dulu.")

    L = instaloader.Instaloader(
        download_pictures=False,
        download_videos=False,
        download_video_thumbnails=False,
        download_geotags=False,
        download_comments=False,
        save_metadata=False,
        quiet=True,
        max_connection_attempts=1,
    )
    sesi = env.get("IG_SESI", "")
    if sesi:
        try:
            L.load_session_from_file(sesi)
            print(f"Memakai sesi login @{sesi}.")
        except FileNotFoundError:
            sys.exit(f"Sesi @{sesi} belum ada. Jalankan dulu: instaloader --login {sesi}")

    terlihat = muat_terlihat()
    sudah = set(terlihat)
    baru: list[dict] = []
    for i, akun in enumerate(akun_daftar):
        if i:
            time.sleep(8)  # jeda sopan antar-akun
        print(f"Membaca @{akun}…")
        pos = ambil_akun(L, akun, arg.maks)
        segar = [p for p in pos if p["kode"] not in sudah]
        print(f"  {len(pos)} postingan terbaru, {len(segar)} belum pernah dikirim.")
        baru.extend(segar)

    if arg.coba:
        for p in baru:
            print(f"- @{p['akun']} {p['kode']} {p['waktu'][:10]}: {p['caption'][:90]!r}")
        print(f"Mode coba: {len(baru)} postingan tidak dikirim.")
        return

    total = {"baru": 0, "bukanLomba": 0, "dilewati": 0, "gagal": 0}
    for i in range(0, len(baru), PER_KIRIM):
        kelompok = baru[i : i + PER_KIRIM]
        r = kirim(url, rahasia, kelompok)
        if r is None:
            print("Berhenti; sisa postingan dikirim di putaran berikutnya.")
            break
        gagal_ai = set(r.get("gagalAi", []))
        for p in kelompok:
            if p["kode"] not in gagal_ai:
                terlihat.append(p["kode"])
        simpan_terlihat(terlihat)
        total["baru"] += r.get("baru", 0)
        total["bukanLomba"] += r.get("bukanLomba", 0)
        total["dilewati"] += r.get("dilewati", 0)
        total["gagal"] += len(gagal_ai)

    print(
        f"Selesai: {total['baru']} lomba baru masuk HMIF Center, {total['bukanLomba']} bukan info lomba, "
        f"{total['dilewati']} dilewati (sudah ada/lewat tenggat), {total['gagal']} gagal dibaca AI (dicoba lagi nanti)."
    )


if __name__ == "__main__":
    main()
