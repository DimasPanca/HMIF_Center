-- 067_wajib_ganti_sandi — penanda wajib ganti password setelah direset Admin (ADR-081).
--
-- Admin → Pengguna → Reset password menyimpan hash sementara dengan wajib_ganti = true; selama
-- penanda menyala layout dasbor mengarahkan pengguna ke /ganti-password. Ganti password sendiri
-- (setelSandi) mematikannya, sehingga Admin tidak mengetahui password akhir pengguna.
-- Tidak ada policy baru: kredensial tetap deny-all untuk peran klien (065).
-- Idempotent dari kosong.

ALTER TABLE kredensial ADD COLUMN IF NOT EXISTS wajib_ganti BOOLEAN NOT NULL DEFAULT false;
