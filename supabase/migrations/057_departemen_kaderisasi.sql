-- 057_departemen_kaderisasi — fitur khusus Departemen Kaderisasi (ADR-068, docs/ai/FITUR_DEPARTEMEN.md).
--
--   mahasiswa      data mahasiswa Informatika (NIM, nama, tahun masuk), diimpor dari Excel. Data
--                  induk lintas periode. Data pribadi: hanya Kaderisasi, Ketua, Wakil yang membaca.
--   arsip_kajian   arsip hasil kajian (berkas PDF/DOCX dan/atau tautan).
--   bahan_isu      isu nasional yang disimpan dari umpan berita sebagai bahan kajian.
--   form KAJIAN    kategori form baru: survei pendapat KBM tentang suatu isu, dibuat pengurus Kaderisasi.
--
-- Idempotent dari kosong.

-- ---------------------------------------------------------------------------
-- mahasiswa
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS mahasiswa (
  nim           TEXT PRIMARY KEY CHECK (nim ~ '^\d{8,12}$'),
  nama          TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 2 AND 200),
  tahun_masuk   INT NOT NULL CHECK (tahun_masuk BETWEEN 1990 AND 2100),
  status        TEXT NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'LULUS', 'CUTI', 'KELUAR')),
  catatan       TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 500),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mahasiswa_nama ON mahasiswa (lower(nama));
CREATE INDEX IF NOT EXISTS mahasiswa_angkatan ON mahasiswa (tahun_masuk);

-- Sengaja tanpa trigger fn_audit per baris: impor 600+ baris akan menulis 600+ baris audit berisi data
-- pribadi yang terbaca Admin. Impor dicatat aplikasi sebagai satu baris ringkasan tanpa isi (ADR-068).
CREATE OR REPLACE TRIGGER trg_updated_at_mahasiswa BEFORE UPDATE ON mahasiswa
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

ALTER TABLE mahasiswa ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON mahasiswa TO authenticated;
DROP POLICY IF EXISTS mahasiswa_select ON mahasiswa;
CREATE POLICY mahasiswa_select ON mahasiswa FOR SELECT USING (baca_ruang_dept('KAD'));
DROP POLICY IF EXISTS mahasiswa_tulis ON mahasiswa;
CREATE POLICY mahasiswa_tulis ON mahasiswa FOR ALL USING (anggota_dept('KAD')) WITH CHECK (anggota_dept('KAD'));

-- ---------------------------------------------------------------------------
-- arsip_kajian
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS arsip_kajian (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id    UUID NOT NULL REFERENCES periode(id),
  judul         TEXT NOT NULL CHECK (length(trim(judul)) BETWEEN 3 AND 300),
  topik         TEXT NOT NULL DEFAULT '' CHECK (length(topik) <= 200),
  ringkasan     TEXT NOT NULL DEFAULT '' CHECK (length(ringkasan) <= 5000),
  tanggal       DATE,
  tautan        TEXT CHECK (tautan IS NULL OR (tautan ~ '^https?://' AND length(tautan) <= 1000)),
  storage_key   TEXT CHECK (storage_key IS NULL OR storage_key ~ '^arsip-kajian/[0-9a-f-]{36}\.(pdf|docx)$'),
  mime          TEXT,
  ukuran        INTEGER CHECK (ukuran IS NULL OR (ukuran > 0 AND ukuran <= 15728640)),
  nama_berkas   TEXT CHECK (nama_berkas IS NULL OR length(nama_berkas) BETWEEN 1 AND 255),
  dibuat_oleh   UUID REFERENCES app_user(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT arsip_kajian_berkas_lengkap CHECK ((storage_key IS NULL) = (mime IS NULL) AND (storage_key IS NULL) = (ukuran IS NULL))
);
CREATE INDEX IF NOT EXISTS arsip_kajian_periode ON arsip_kajian (periode_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bahan_isu (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id    UUID NOT NULL REFERENCES periode(id),
  judul         TEXT NOT NULL CHECK (length(trim(judul)) BETWEEN 3 AND 500),
  tautan        TEXT NOT NULL CHECK (tautan ~ '^https?://' AND length(tautan) <= 1000),
  sumber        TEXT NOT NULL DEFAULT '' CHECK (length(sumber) <= 100),
  terbit        TIMESTAMPTZ,
  catatan       TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 2000),
  dibuat_oleh   UUID REFERENCES app_user(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS bahan_isu_unik ON bahan_isu (periode_id, tautan);

CREATE OR REPLACE TRIGGER trg_updated_at_arsip_kajian BEFORE UPDATE ON arsip_kajian
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_arsip_kajian AFTER INSERT OR UPDATE OR DELETE ON arsip_kajian
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE OR REPLACE TRIGGER trg_audit_bahan_isu AFTER INSERT OR UPDATE OR DELETE ON bahan_isu
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE arsip_kajian ENABLE ROW LEVEL SECURITY;
ALTER TABLE bahan_isu ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON arsip_kajian, bahan_isu TO authenticated;
DROP POLICY IF EXISTS arsip_kajian_select ON arsip_kajian;
CREATE POLICY arsip_kajian_select ON arsip_kajian FOR SELECT USING (baca_ruang_dept('KAD'));
DROP POLICY IF EXISTS arsip_kajian_tulis ON arsip_kajian;
CREATE POLICY arsip_kajian_tulis ON arsip_kajian FOR ALL
  USING (anggota_dept('KAD') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('KAD') AND periode_id = periode_aktif());
DROP POLICY IF EXISTS bahan_isu_select ON bahan_isu;
CREATE POLICY bahan_isu_select ON bahan_isu FOR SELECT USING (baca_ruang_dept('KAD'));
DROP POLICY IF EXISTS bahan_isu_tulis ON bahan_isu;
CREATE POLICY bahan_isu_tulis ON bahan_isu FOR ALL
  USING (anggota_dept('KAD') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('KAD') AND periode_id = periode_aktif());

-- ---------------------------------------------------------------------------
-- Form kategori KAJIAN (form organisasi, tidak terikat acara)
-- ---------------------------------------------------------------------------

DO $$
DECLARE r RECORD;
BEGIN
  -- CHECK kategori di 052 tidak bernama; cari lewat definisinya lalu ganti.
  FOR r IN
    SELECT c.conrelid::regclass::text AS tabel, c.conname
    FROM pg_constraint c
    WHERE c.conrelid IN ('form'::regclass, 'form_template'::regclass) AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%PENDATAAN_PENGURUS%' AND c.conname NOT IN ('form_kategori_acara', 'form_kategori_cek', 'form_template_kategori_cek')
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tabel, r.conname);
  END LOOP;
END $$;

ALTER TABLE form DROP CONSTRAINT IF EXISTS form_kategori_cek;
ALTER TABLE form ADD CONSTRAINT form_kategori_cek
  CHECK (kategori IN ('PENDAFTARAN','EVALUASI','OPEN_RECRUITMENT','PENDATAAN_PENGURUS','KAJIAN','LAINNYA'));
ALTER TABLE form_template DROP CONSTRAINT IF EXISTS form_template_kategori_cek;
ALTER TABLE form_template ADD CONSTRAINT form_template_kategori_cek
  CHECK (kategori IN ('PENDAFTARAN','EVALUASI','OPEN_RECRUITMENT','PENDATAAN_PENGURUS','KAJIAN','LAINNYA'));
ALTER TABLE form DROP CONSTRAINT IF EXISTS form_kategori_acara;
ALTER TABLE form ADD CONSTRAINT form_kategori_acara CHECK (
  (kategori IN ('PENDAFTARAN','EVALUASI') AND kepanitiaan_id IS NOT NULL)
  OR (kategori IN ('OPEN_RECRUITMENT','PENDATAAN_PENGURUS','KAJIAN') AND kepanitiaan_id IS NULL)
  OR kategori = 'LAINNYA'
);

-- Pengurus Kaderisasi boleh membuat form KAJIAN (selain penulis yang sudah ada di 053).
DROP POLICY IF EXISTS form_insert ON form;
CREATE POLICY form_insert ON form FOR INSERT WITH CHECK (
  dibuat_oleh = auth.uid() AND (
    has_role('ADMIN','KETUA','WAKIL','SEKUM')
    OR (kepanitiaan_id IS NOT NULL
        AND kepanitiaan_id = ANY (my_kepanitiaan())
        AND has_role('BENDUM','KADEPT','ANGGOTA'))
    OR (kategori = 'KAJIAN' AND anggota_dept('KAD'))
  )
);
