-- 061_ruangan_sekretaris — peminjaman ruangan hanya Sekretaris (ADR-072).
--
-- Sebelumnya Kadept boleh mencatat peminjaman (015b) dan semua pengguna masuk boleh membaca jadwal.
-- Pemilik memutuskan fitur ini hanya untuk Sekretaris; Admin tetap sebagai pengelola sistem.
-- Lapis aplikasi: baris `ruangan` di lib/auth/permissions.ts. Daftar ruangan (master data) tetap
-- terbaca semua pengguna masuk karena tidak berisi jadwal atau kegiatan.
-- Idempotent dari kosong.

DROP POLICY IF EXISTS booking_ruangan_select ON booking_ruangan;
CREATE POLICY booking_ruangan_select ON booking_ruangan FOR SELECT
  USING (has_role('ADMIN','SEKUM'));

DROP POLICY IF EXISTS booking_ruangan_insert ON booking_ruangan;
CREATE POLICY booking_ruangan_insert ON booking_ruangan FOR INSERT
  WITH CHECK (has_role('ADMIN','SEKUM') AND periode_id = periode_aktif());
