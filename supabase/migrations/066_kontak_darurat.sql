-- 066_kontak_darurat — kontak darurat pengurus (ADR-079).
--
-- Disimpan di tabel terpisah, BUKAN kolom `pengurus`: `pengurus` terbaca seluruh pengurus (policy
-- pengurus_select USING true), sedangkan nomor darurat dan nama keluarga hanya perlu dilihat orang yang
-- bertanggung jawab atas pengurus itu:
--   baca   ADMIN, KETUA, WAKIL, SEKUM (seluruh himpunan); KADEPT untuk departemennya; pemiliknya sendiri
--   tulis  ADMIN, SEKUM (pengelola Data Pengurus)
-- Data pribadi → sengaja TANPA trigger fn_audit (pola ADR-069/077): baris audit tidak boleh menyalin
-- nomor telepon. Aplikasi mencatat ringkasan tanpa isi.
-- Idempotent dari kosong.

CREATE TABLE IF NOT EXISTS pengurus_kontak_darurat (
  pengurus_id    UUID PRIMARY KEY REFERENCES pengurus(id) ON DELETE CASCADE,
  -- Disimpan dalam bentuk yang diketik (mis. "+62 812-3456-7890"); aplikasi menormalkan ke 08…/+62….
  nomor          TEXT NOT NULL CHECK (nomor ~ '^\+?[0-9][0-9 ()-]{6,23}$'),
  -- Sebagian pengurus mencantumkan dua nomor (ayah dan ibu); nomor kedua tidak boleh hilang.
  nomor_2        TEXT CHECK (nomor_2 IS NULL OR nomor_2 ~ '^\+?[0-9][0-9 ()-]{6,23}$'),
  -- "Nama - Hubungan", mis. "Siti Aminah - Ibu" (atau dua orang bila nomornya dua).
  nama_hubungan  TEXT NOT NULL CHECK (length(trim(nama_hubungan)) BETWEEN 2 AND 150),
  diubah_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE pengurus_kontak_darurat ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pengurus_kontak_darurat FROM anon;

DROP POLICY IF EXISTS kontak_darurat_select ON pengurus_kontak_darurat;
CREATE POLICY kontak_darurat_select ON pengurus_kontak_darurat FOR SELECT USING (
  has_role('ADMIN', 'KETUA', 'WAKIL', 'SEKUM')
  OR EXISTS (
    SELECT 1 FROM pengurus p
    WHERE p.id = pengurus_kontak_darurat.pengurus_id
      AND (
        p.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM user_role ur JOIN periode pr ON pr.id = ur.periode_id AND pr.status = 'AKTIF'
          WHERE ur.user_id = auth.uid() AND ur.role = 'KADEPT' AND ur.departemen_id = p.departemen_id
        )
      )
  )
);
DROP POLICY IF EXISTS kontak_darurat_insert ON pengurus_kontak_darurat;
CREATE POLICY kontak_darurat_insert ON pengurus_kontak_darurat FOR INSERT WITH CHECK (has_role('ADMIN', 'SEKUM'));
DROP POLICY IF EXISTS kontak_darurat_update ON pengurus_kontak_darurat;
CREATE POLICY kontak_darurat_update ON pengurus_kontak_darurat FOR UPDATE USING (has_role('ADMIN', 'SEKUM'));
DROP POLICY IF EXISTS kontak_darurat_delete ON pengurus_kontak_darurat;
CREATE POLICY kontak_darurat_delete ON pengurus_kontak_darurat FOR DELETE USING (has_role('ADMIN', 'SEKUM'));

GRANT SELECT, INSERT, UPDATE, DELETE ON pengurus_kontak_darurat TO authenticated;

-- Login dengan NIM (ADR-079): pencarian akun per NIM.
CREATE INDEX IF NOT EXISTS app_user_nim ON app_user (nim);
