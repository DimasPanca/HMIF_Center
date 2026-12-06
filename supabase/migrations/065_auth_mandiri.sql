-- 065_auth_mandiri — login tanpa Supabase Auth (ADR-078).
--
--   kredensial  hash password per pengguna. Format: bcrypt ($2a$/$2b$, hasil salinan dari Supabase Auth
--               supaya password lama tetap berlaku) atau scrypt$N$r$p$salt$hash (hash baru; bcrypt
--               diganti scrypt otomatis saat login berhasil).
--   sesi_login  sesi peramban. Yang disimpan SHA-256 token (64 hex), bukan tokennya: isi tabel yang bocor
--               tidak bisa dipakai masuk. Kedaluwarsa diperpanjang middleware saat pengguna aktif.
--
-- Kedua tabel hanya diakses server (Prisma/driver Neon sebagai pemilik). RLS menyala tanpa policy dan
-- tanpa hak untuk anon/authenticated, jadi klien mana pun yang memakai peran itu tidak melihat apa-apa.
-- Tanpa fn_audit: login dicatat aplikasi ke audit_log (aksi LOGIN/LOGIN_GAGAL) tanpa hash atau token.
-- Idempotent dari kosong.

CREATE TABLE IF NOT EXISTS kredensial (
  user_id        UUID PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
  password_hash  TEXT NOT NULL CHECK (password_hash ~ '^(\$2[aby]\$\d{2}\$.{53}|scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+)$'),
  diubah_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sesi_login (
  token_hash      TEXT PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  user_id         UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  dibuat_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  kedaluwarsa_at  TIMESTAMPTZ NOT NULL,
  ip_address      INET,
  user_agent      TEXT CHECK (user_agent IS NULL OR length(user_agent) <= 500)
);
CREATE INDEX IF NOT EXISTS sesi_login_user ON sesi_login (user_id);
CREATE INDEX IF NOT EXISTS sesi_login_kedaluwarsa ON sesi_login (kedaluwarsa_at);

ALTER TABLE kredensial ENABLE ROW LEVEL SECURITY;
ALTER TABLE sesi_login ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON kredensial, sesi_login FROM anon, authenticated;

-- Pembersih untuk cron harian: sesi yang sudah kedaluwarsa.
CREATE OR REPLACE FUNCTION public.sesi_login_bersihkan() RETURNS INTEGER
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH h AS (DELETE FROM sesi_login WHERE kedaluwarsa_at < now() RETURNING 1) SELECT count(*)::int FROM h
$$;
REVOKE ALL ON FUNCTION public.sesi_login_bersihkan() FROM PUBLIC, anon, authenticated;
