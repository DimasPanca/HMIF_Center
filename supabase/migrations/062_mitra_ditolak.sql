-- 062_mitra_ditolak — perusahaan temuan radar yang ditolak pengurus (ADR-075).
--
-- Radar sponsor otomatis membuat mitra ber-`asal = 'KANDIDAT_AI'`. Bila pengurus menghapusnya, barisnya
-- tidak dihapus melainkan ditandai `DITOLAK` supaya putaran radar berikutnya tidak memunculkannya lagi
-- (indeks unik periode + nama tetap menjaganya). Baris DITOLAK tidak ditampilkan aplikasi.
-- Idempotent dari kosong.

ALTER TABLE mitra_perusahaan DROP CONSTRAINT IF EXISTS mitra_perusahaan_asal_check;
ALTER TABLE mitra_perusahaan ADD CONSTRAINT mitra_perusahaan_asal_check
  CHECK (asal IN ('MANUAL', 'KANDIDAT_AI', 'DITOLAK'));
