-- 059_departemen_kominfo — fitur khusus Departemen Kominfo (ADR-070, docs/ai/FITUR_DEPARTEMEN.md).
--
--   hari_penting   kalender hari penting yang bisa diedit: libur nasional, cuti bersama, peringatan
--                  nasional, hari internasional, hari teknologi. Data induk lintas periode; dibaca semua
--                  pengurus, ditulis Kominfo. Diisi awal: hari tetap tahunan + SKB 3 Menteri 2027.
--   ide_konten     ide konten (dari umpan berita teknologi atau manual) sampai dijadwalkan dan terbit.
--   aset           logo, palet warna, templat, dll. Kominfo mengunggah; semua pengurus membaca/mengunduh.
--
-- Idempotent dari kosong.

-- ---------------------------------------------------------------------------
-- hari_penting
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS hari_penting (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  -- Untuk entri berulang tahunan, tahun di `tanggal` diabaikan (hanya bulan dan hari yang dipakai).
  tanggal     DATE NOT NULL,
  berulang    BOOLEAN NOT NULL DEFAULT false,
  nama        TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 3 AND 200),
  jenis       TEXT NOT NULL CHECK (jenis IN ('LIBUR_NASIONAL', 'CUTI_BERSAMA', 'PERINGATAN_NASIONAL',
                                             'INTERNASIONAL', 'TEKNOLOGI')),
  catatan     TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 500),
  sumber      TEXT NOT NULL DEFAULT '' CHECK (length(sumber) <= 200),
  dibuat_oleh UUID REFERENCES app_user(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS hari_penting_unik ON hari_penting (tanggal, lower(nama));
CREATE INDEX IF NOT EXISTS hari_penting_bulan ON hari_penting ((extract(month FROM tanggal)), berulang);

CREATE OR REPLACE TRIGGER trg_updated_at_hari_penting BEFORE UPDATE ON hari_penting
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_hari_penting AFTER INSERT OR UPDATE OR DELETE ON hari_penting
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE hari_penting ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON hari_penting TO authenticated;
DROP POLICY IF EXISTS hari_penting_select ON hari_penting;
CREATE POLICY hari_penting_select ON hari_penting FOR SELECT USING (cardinality(auth_roles()) > 0);
DROP POLICY IF EXISTS hari_penting_tulis ON hari_penting;
CREATE POLICY hari_penting_tulis ON hari_penting FOR ALL
  USING (anggota_dept('KOMINFO')) WITH CHECK (anggota_dept('KOMINFO'));

-- Isian awal. Tahun 2000 dipakai sebagai penanda untuk entri berulang (tahun kabisat, aman untuk 29 Feb).
INSERT INTO hari_penting (tanggal, berulang, nama, jenis, catatan, sumber)
SELECT v.tanggal::date, v.berulang, v.nama, v.jenis, v.catatan, v.sumber
FROM (VALUES
  -- Libur nasional bertanggal tetap
  ('2000-01-01', true, 'Tahun Baru Masehi', 'LIBUR_NASIONAL', '', 'Hari tetap'),
  ('2000-05-01', true, 'Hari Buruh Internasional', 'LIBUR_NASIONAL', '', 'Hari tetap'),
  ('2000-06-01', true, 'Hari Lahir Pancasila', 'LIBUR_NASIONAL', '', 'Hari tetap'),
  ('2000-08-17', true, 'Hari Proklamasi Kemerdekaan RI', 'LIBUR_NASIONAL', '', 'Hari tetap'),
  ('2000-12-25', true, 'Hari Raya Natal', 'LIBUR_NASIONAL', '', 'Hari tetap'),
  -- Libur nasional dan cuti bersama 2027 yang tanggalnya berpindah (SKB 3 Menteri Nomor 1205, 3, 2 Tahun 2026)
  ('2027-01-05', false, 'Isra Mikraj Nabi Muhammad SAW 1448 H', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-02-05', false, 'Cuti Bersama Tahun Baru Imlek', 'CUTI_BERSAMA', '', 'SKB 3 Menteri 2027'),
  ('2027-02-06', false, 'Tahun Baru Imlek 2578 Kongzili', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-03-08', false, 'Hari Suci Nyepi (Tahun Baru Saka 1949)', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-03-09', false, 'Cuti Bersama Idulfitri', 'CUTI_BERSAMA', '', 'SKB 3 Menteri 2027'),
  ('2027-03-10', false, 'Idulfitri 1448 H', 'LIBUR_NASIONAL', 'Hari pertama', 'SKB 3 Menteri 2027'),
  ('2027-03-11', false, 'Idulfitri 1448 H (hari kedua)', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-03-12', false, 'Cuti Bersama Idulfitri (12 Maret)', 'CUTI_BERSAMA', '', 'SKB 3 Menteri 2027'),
  ('2027-03-15', false, 'Cuti Bersama Idulfitri (15 Maret)', 'CUTI_BERSAMA', '', 'SKB 3 Menteri 2027'),
  ('2027-03-25', false, 'Cuti Bersama Wafat Yesus Kristus', 'CUTI_BERSAMA', '', 'SKB 3 Menteri 2027'),
  ('2027-03-26', false, 'Wafat Yesus Kristus', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-03-28', false, 'Kebangkitan Yesus Kristus (Paskah)', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-05-06', false, 'Kenaikan Yesus Kristus', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-05-17', false, 'Iduladha 1448 H', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-05-18', false, 'Cuti Bersama Iduladha', 'CUTI_BERSAMA', '', 'SKB 3 Menteri 2027'),
  ('2027-05-19', false, 'Cuti Bersama Waisak', 'CUTI_BERSAMA', '', 'SKB 3 Menteri 2027'),
  ('2027-05-20', false, 'Hari Raya Waisak 2571 BE', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-06-06', false, 'Tahun Baru Islam 1449 H', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-08-15', false, 'Maulid Nabi Muhammad SAW', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  ('2027-12-24', false, 'Cuti Bersama Natal', 'CUTI_BERSAMA', '', 'SKB 3 Menteri 2027'),
  ('2027-12-26', false, 'Isra Mikraj Nabi Muhammad SAW 1449 H', 'LIBUR_NASIONAL', '', 'SKB 3 Menteri 2027'),
  -- Peringatan nasional (bukan libur)
  ('2000-02-09', true, 'Hari Pers Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-02-21', true, 'Hari Peduli Sampah Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-04-01', true, 'Hari Penyiaran Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-04-21', true, 'Hari Kartini', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-05-02', true, 'Hari Pendidikan Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-05-20', true, 'Hari Kebangkitan Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-07-23', true, 'Hari Anak Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-08-14', true, 'Hari Pramuka', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-10-01', true, 'Hari Kesaktian Pancasila', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-10-02', true, 'Hari Batik Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-10-04', true, 'Hari Jadi Provinsi Banten', 'PERINGATAN_NASIONAL', 'Hari jadi daerah', 'Hari tetap'),
  ('2000-10-22', true, 'Hari Santri Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-10-28', true, 'Hari Sumpah Pemuda', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-11-10', true, 'Hari Pahlawan', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-11-25', true, 'Hari Guru Nasional', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  ('2000-12-22', true, 'Hari Ibu', 'PERINGATAN_NASIONAL', '', 'Hari tetap'),
  -- Hari internasional
  ('2000-03-08', true, 'Hari Perempuan Internasional', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-04-22', true, 'Hari Bumi', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-06-05', true, 'Hari Lingkungan Hidup Sedunia', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-08-12', true, 'Hari Remaja Internasional', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-09-08', true, 'Hari Aksara Internasional', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-09-21', true, 'Hari Perdamaian Internasional', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-10-10', true, 'Hari Kesehatan Mental Sedunia', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-12-01', true, 'Hari AIDS Sedunia', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-12-09', true, 'Hari Antikorupsi Sedunia', 'INTERNASIONAL', '', 'Hari tetap'),
  ('2000-12-10', true, 'Hari Hak Asasi Manusia', 'INTERNASIONAL', '', 'Hari tetap'),
  -- Hari bertema teknologi
  ('2000-01-28', true, 'Hari Privasi Data (Data Privacy Day)', 'TEKNOLOGI', 'Cocok untuk konten keamanan data pribadi', 'Hari tetap'),
  ('2000-03-14', true, 'Hari Pi (Pi Day)', 'TEKNOLOGI', '', 'Hari tetap'),
  ('2000-03-31', true, 'Hari Cadangan Data Sedunia (World Backup Day)', 'TEKNOLOGI', '', 'Hari tetap'),
  ('2000-04-21', true, 'Hari Kreativitas dan Inovasi Sedunia', 'TEKNOLOGI', '', 'Hari tetap'),
  ('2000-05-17', true, 'Hari Telekomunikasi dan Masyarakat Informasi Sedunia', 'TEKNOLOGI', '', 'Hari tetap'),
  ('2000-08-10', true, 'Hari Kebangkitan Teknologi Nasional (Hakteknas)', 'TEKNOLOGI', '', 'Hari tetap'),
  ('2000-08-19', true, 'Hari Fotografi Sedunia', 'TEKNOLOGI', '', 'Hari tetap'),
  ('2000-09-13', true, 'Hari Programmer (Programmers'' Day)', 'TEKNOLOGI', 'Hari ke-256; 12 September di tahun kabisat', 'Hari tetap'),
  ('2000-09-27', true, 'Hari Bakti Pos dan Telekomunikasi', 'TEKNOLOGI', '', 'Hari tetap'),
  ('2000-09-28', true, 'Hari Akses Informasi Universal Internasional', 'TEKNOLOGI', '', 'Hari tetap'),
  ('2000-11-30', true, 'Hari Keamanan Komputer (Computer Security Day)', 'TEKNOLOGI', '', 'Hari tetap')
) AS v(tanggal, berulang, nama, jenis, catatan, sumber)
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- ide_konten
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS ide_konten (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id      UUID NOT NULL REFERENCES periode(id),
  judul           TEXT NOT NULL CHECK (length(trim(judul)) BETWEEN 3 AND 300),
  catatan         TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 3000),
  sumber_tautan   TEXT CHECK (sumber_tautan IS NULL OR (sumber_tautan ~ '^https?://' AND length(sumber_tautan) <= 1000)),
  sumber          TEXT NOT NULL DEFAULT '' CHECK (length(sumber) <= 100),
  format          TEXT NOT NULL DEFAULT 'FEED' CHECK (format IN ('FEED', 'CAROUSEL', 'REELS', 'STORY', 'ARTIKEL')),
  status          TEXT NOT NULL DEFAULT 'IDE' CHECK (status IN ('IDE', 'DIJADWALKAN', 'TERBIT', 'BATAL')),
  tanggal_rencana DATE,
  tautan_terbit   TEXT CHECK (tautan_terbit IS NULL OR (tautan_terbit ~ '^https?://' AND length(tautan_terbit) <= 1000)),
  dibuat_oleh     UUID REFERENCES app_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ide_konten_jadwal CHECK (status <> 'DIJADWALKAN' OR tanggal_rencana IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ide_konten_periode ON ide_konten (periode_id, status, tanggal_rencana);
CREATE UNIQUE INDEX IF NOT EXISTS ide_konten_sumber_unik ON ide_konten (periode_id, sumber_tautan) WHERE sumber_tautan IS NOT NULL;

CREATE OR REPLACE TRIGGER trg_updated_at_ide_konten BEFORE UPDATE ON ide_konten
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_ide_konten AFTER INSERT OR UPDATE OR DELETE ON ide_konten
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE ide_konten ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON ide_konten TO authenticated;
DROP POLICY IF EXISTS ide_konten_select ON ide_konten;
CREATE POLICY ide_konten_select ON ide_konten FOR SELECT USING (baca_ruang_dept('KOMINFO'));
DROP POLICY IF EXISTS ide_konten_tulis ON ide_konten;
CREATE POLICY ide_konten_tulis ON ide_konten FOR ALL
  USING (anggota_dept('KOMINFO') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('KOMINFO') AND periode_id = periode_aktif());

-- ---------------------------------------------------------------------------
-- aset
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS aset (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  nama         TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 2 AND 200),
  kategori     TEXT NOT NULL CHECK (kategori IN ('LOGO', 'PALET', 'TEMPLAT', 'FONT', 'FOTO', 'LAINNYA')),
  deskripsi    TEXT NOT NULL DEFAULT '' CHECK (length(deskripsi) <= 1000),
  -- Palet: [{ "nama": "Navy HMIF", "hex": "#22408F" }]. Kategori lain boleh tanpa warna.
  warna        JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(warna) = 'array' AND jsonb_array_length(warna) <= 24),
  storage_key  TEXT CHECK (storage_key IS NULL OR storage_key ~ '^aset-desain/[0-9a-f-]{36}\.(png|jpg|webp|svg|pdf|zip|ttf|otf)$'),
  mime         TEXT,
  ukuran       INTEGER CHECK (ukuran IS NULL OR (ukuran > 0 AND ukuran <= 26214400)),
  nama_berkas  TEXT CHECK (nama_berkas IS NULL OR length(nama_berkas) BETWEEN 1 AND 255),
  dibuat_oleh  UUID REFERENCES app_user(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT aset_berkas_lengkap CHECK ((storage_key IS NULL) = (mime IS NULL) AND (storage_key IS NULL) = (ukuran IS NULL)),
  CONSTRAINT aset_isi CHECK (storage_key IS NOT NULL OR jsonb_array_length(warna) > 0)
);
CREATE INDEX IF NOT EXISTS aset_kategori ON aset (kategori, created_at DESC);

CREATE OR REPLACE TRIGGER trg_updated_at_aset BEFORE UPDATE ON aset
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_aset AFTER INSERT OR UPDATE OR DELETE ON aset
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE aset ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON aset TO authenticated;
DROP POLICY IF EXISTS aset_select ON aset;
CREATE POLICY aset_select ON aset FOR SELECT USING (cardinality(auth_roles()) > 0);
DROP POLICY IF EXISTS aset_tulis ON aset;
CREATE POLICY aset_tulis ON aset FOR ALL
  USING (anggota_dept('KOMINFO')) WITH CHECK (anggota_dept('KOMINFO'));
