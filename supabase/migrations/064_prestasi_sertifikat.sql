-- 064_prestasi_sertifikat — sertifikat pendataan bakat dan pendataan prestasi (ADR-077).
--
--   bakat.sertifikat_*  unggahan sertifikat (JPG/PDF) di form publik /bakat, opsional.
--   prestasi            isian form publik /prestasi (tanpa akun). Dibaca:
--                         - Kominfo: daftar apresiasi = tugas desain (status Belum/Dikerjakan/Selesai);
--                         - Internal: "List data mahasiswa berprestasi" (impor/ekspor Excel).
--                       Ketua dan Wakil ikut membaca (predikat baca_ruang_dept).
--
-- Berkas disimpan di storage privat; tabel hanya menyimpan key, MIME, dan ukuran. Kedua tabel memuat data
-- pribadi (NIM, nomor WA), jadi sengaja TANPA trigger fn_audit (pola ADR-069); aplikasi mencatat
-- ringkasan tanpa isi. Isian publik masuk lewat konteks layanan; pengguna masuk tidak bisa INSERT
-- langsung kecuali pengurus Internal (impor).
-- Idempotent dari kosong.

ALTER TABLE bakat ADD COLUMN IF NOT EXISTS sertifikat_key TEXT;
ALTER TABLE bakat ADD COLUMN IF NOT EXISTS sertifikat_mime TEXT;
ALTER TABLE bakat ADD COLUMN IF NOT EXISTS sertifikat_ukuran INT;
ALTER TABLE bakat DROP CONSTRAINT IF EXISTS bakat_sertifikat_cek;
-- Ketiga kolom terisi bersamaan atau kosong bersamaan. Ditulis dengan IS NOT NULL eksplisit: tanpa itu
-- `NULL IN (...)` bernilai NULL dan CHECK justru meloloskannya.
ALTER TABLE bakat ADD CONSTRAINT bakat_sertifikat_cek CHECK (
  (sertifikat_key IS NULL AND sertifikat_mime IS NULL AND sertifikat_ukuran IS NULL)
  OR (sertifikat_key IS NOT NULL AND sertifikat_mime IS NOT NULL AND sertifikat_ukuran IS NOT NULL
      AND sertifikat_key ~ '^bakat/sertifikat/[0-9a-f-]{36}\.(jpg|pdf)$'
      AND sertifikat_mime IN ('image/jpeg', 'application/pdf')
      AND sertifikat_ukuran BETWEEN 1 AND 1048576)
);

CREATE TABLE IF NOT EXISTS prestasi (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id         UUID NOT NULL REFERENCES periode(id),
  nama               TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 2 AND 200),
  nim                TEXT NOT NULL CHECK (nim ~ '^\d{8,12}$'),
  jurusan            TEXT NOT NULL DEFAULT '' CHECK (length(jurusan) <= 100),
  tingkat            TEXT NOT NULL CHECK (tingkat IN ('INTERNASIONAL', 'NASIONAL', 'UNIVERSITAS')),
  nama_prestasi      TEXT NOT NULL CHECK (length(trim(nama_prestasi)) BETWEEN 2 AND 300),
  nama_kegiatan      TEXT NOT NULL CHECK (length(trim(nama_kegiatan)) BETWEEN 2 AND 300),
  penyelenggara      TEXT NOT NULL DEFAULT '' CHECK (length(penyelenggara) <= 300),
  peringkat          TEXT NOT NULL DEFAULT '' CHECK (length(peringkat) <= 100),
  pembimbing         TEXT NOT NULL DEFAULT '' CHECK (length(pembimbing) <= 200),
  url_penyelenggara  TEXT CHECK (url_penyelenggara IS NULL OR (url_penyelenggara ~ '^https?://' AND length(url_penyelenggara) <= 500)),
  tema               TEXT NOT NULL DEFAULT '' CHECK (length(tema) <= 300),
  kontak             TEXT NOT NULL DEFAULT '' CHECK (length(kontak) <= 30),
  foto_key           TEXT CHECK (foto_key IS NULL OR foto_key ~ '^prestasi/foto/[0-9a-f-]{36}\.jpg$'),
  foto_ukuran        INT CHECK (foto_ukuran IS NULL OR foto_ukuran BETWEEN 1 AND 1048576),
  sertifikat_key     TEXT CHECK (sertifikat_key IS NULL OR sertifikat_key ~ '^prestasi/sertifikat/[0-9a-f-]{36}\.(jpg|pdf)$'),
  sertifikat_mime    TEXT CHECK (sertifikat_mime IS NULL OR sertifikat_mime IN ('image/jpeg', 'application/pdf')),
  sertifikat_ukuran  INT CHECK (sertifikat_ukuran IS NULL OR sertifikat_ukuran BETWEEN 1 AND 1048576),
  -- FORM: dari form publik; IMPOR: dari Excel Internal.
  asal               TEXT NOT NULL DEFAULT 'FORM' CHECK (asal IN ('FORM', 'IMPOR')),
  -- Tugas desain apresiasi Kominfo.
  status_desain      TEXT NOT NULL DEFAULT 'BELUM' CHECK (status_desain IN ('BELUM', 'DIKERJAKAN', 'SELESAI')),
  desain_oleh        UUID REFERENCES app_user(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Kirim ganda (prestasi yang sama dari orang yang sama) tidak menggandakan baris.
CREATE UNIQUE INDEX IF NOT EXISTS prestasi_unik
  ON prestasi (periode_id, nim, lower(nama_prestasi), lower(nama_kegiatan));
CREATE INDEX IF NOT EXISTS prestasi_periode ON prestasi (periode_id, created_at DESC);

CREATE OR REPLACE TRIGGER trg_updated_at_prestasi BEFORE UPDATE ON prestasi
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

ALTER TABLE prestasi ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON prestasi TO authenticated;
DROP POLICY IF EXISTS prestasi_select ON prestasi;
CREATE POLICY prestasi_select ON prestasi FOR SELECT
  USING (baca_ruang_dept('KOMINFO') OR baca_ruang_dept('INT'));
DROP POLICY IF EXISTS prestasi_insert ON prestasi;
CREATE POLICY prestasi_insert ON prestasi FOR INSERT
  WITH CHECK (anggota_dept('INT') AND periode_id = periode_aktif());
-- Kominfo mengubah status desain, Internal menyunting data; pembatasan kolom ditegakkan aplikasi.
DROP POLICY IF EXISTS prestasi_update ON prestasi;
CREATE POLICY prestasi_update ON prestasi FOR UPDATE
  USING ((anggota_dept('KOMINFO') OR anggota_dept('INT')) AND periode_id = periode_aktif())
  WITH CHECK ((anggota_dept('KOMINFO') OR anggota_dept('INT')) AND periode_id = periode_aktif());
DROP POLICY IF EXISTS prestasi_delete ON prestasi;
CREATE POLICY prestasi_delete ON prestasi FOR DELETE
  USING (anggota_dept('INT') AND periode_id = periode_aktif());
