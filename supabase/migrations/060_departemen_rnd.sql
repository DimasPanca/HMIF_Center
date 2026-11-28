-- 060_departemen_rnd — fitur khusus Departemen Riset and Development (ADR-071, docs/ai/FITUR_DEPARTEMEN.md).
--
--   penyelenggara_tepercaya  daftar penyelenggara lomba teknologi bergengsi yang bisa diedit RnD (Gemastik,
--                            KMIPN, Compfest, Hology, Arkavidia, dll.). Data induk lintas periode.
--   mentoring_lomba          satu lomba per bulan yang dipilih RnD untuk dimentori. Lomba diambil dari tabel
--                            `lomba` jenis AKADEMIK (migrasi 055, dibagi dengan Internal). Hanya lomba dengan
--                            tenggat minimal 15 hari dari hari pemilihan (zona Asia/Jakarta) yang bisa dipilih.
--   topik_fgd                usulan topik forum diskusi dari isu teknologi, sampai terlaksana.
--
-- Idempotent dari kosong.

-- ---------------------------------------------------------------------------
-- penyelenggara_tepercaya
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS penyelenggara_tepercaya (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  nama        TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 2 AND 120),
  -- Kata kunci untuk mengenali lomba di tabel `lomba` (dicocokkan ke nama dan penyelenggara lomba).
  kata_kunci  TEXT NOT NULL DEFAULT '' CHECK (length(kata_kunci) <= 200),
  bidang      TEXT NOT NULL DEFAULT '' CHECK (length(bidang) <= 200),
  situs       TEXT CHECK (situs IS NULL OR (situs ~ '^https?://' AND length(situs) <= 500)),
  catatan     TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 1000),
  dibuat_oleh UUID REFERENCES app_user(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS penyelenggara_tepercaya_unik ON penyelenggara_tepercaya (lower(nama));

CREATE OR REPLACE TRIGGER trg_updated_at_penyelenggara_tepercaya BEFORE UPDATE ON penyelenggara_tepercaya
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_penyelenggara_tepercaya AFTER INSERT OR UPDATE OR DELETE ON penyelenggara_tepercaya
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE penyelenggara_tepercaya ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON penyelenggara_tepercaya TO authenticated;
DROP POLICY IF EXISTS penyelenggara_tepercaya_select ON penyelenggara_tepercaya;
CREATE POLICY penyelenggara_tepercaya_select ON penyelenggara_tepercaya FOR SELECT USING (cardinality(auth_roles()) > 0);
DROP POLICY IF EXISTS penyelenggara_tepercaya_tulis ON penyelenggara_tepercaya;
CREATE POLICY penyelenggara_tepercaya_tulis ON penyelenggara_tepercaya FOR ALL
  USING (anggota_dept('RND')) WITH CHECK (anggota_dept('RND'));

-- Isian awal: nama dan bidang saja. Situs sengaja kosong; RnD mengisi dari halaman resmi terbaru.
INSERT INTO penyelenggara_tepercaya (nama, kata_kunci, bidang)
SELECT v.nama, v.kata_kunci, v.bidang FROM (VALUES
  ('Gemastik', 'gemastik', 'Pemrograman, data mining, keamanan siber, UX, piranti cerdas, bisnis TIK'),
  ('KMIPN', 'kmipn', 'Lomba TIK politeknik: pemrograman, IoT, keamanan, bisnis TIK'),
  ('COMPFEST', 'compfest', 'Competitive programming, data science, CTF, hackathon'),
  ('Hology', 'hology', 'Competitive programming, data mining, CTF, UI/UX'),
  ('Arkavidia', 'arkavidia', 'Competitive programming, CTF, data science, UX, hackathon'),
  ('Joints', 'joints', 'Competitive programming, data mining, CTF'),
  ('Technocorner', 'technocorner', 'Software development, IoT, CTF, competitive programming'),
  ('Find IT!', 'find it', 'Competitive programming, CTF, data science, hackathon'),
  ('INC (Indonesia National Contest)', 'inc,indonesia national contest', 'Competitive programming tingkat nasional'),
  ('Data Slayer', 'data slayer', 'Machine learning, data science'),
  ('Hackathon nasional (umum)', 'hackathon', 'Hackathon: web, mobile, AI')
) AS v(nama, kata_kunci, bidang)
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- mentoring_lomba
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS mentoring_lomba (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id  UUID NOT NULL REFERENCES periode(id),
  -- Tanggal 1 bulan pemilihan.
  bulan       DATE NOT NULL CHECK (extract(day FROM bulan) = 1),
  lomba_id    UUID NOT NULL REFERENCES lomba(id) ON DELETE RESTRICT,
  alasan      TEXT NOT NULL DEFAULT '' CHECK (length(alasan) <= 2000),
  pembimbing  TEXT NOT NULL DEFAULT '' CHECK (length(pembimbing) <= 200),
  status      TEXT NOT NULL DEFAULT 'DIPILIH' CHECK (status IN ('DIPILIH', 'BERJALAN', 'SELESAI', 'BATAL')),
  jumlah_tim  INT NOT NULL DEFAULT 0 CHECK (jumlah_tim BETWEEN 0 AND 100),
  hasil       TEXT NOT NULL DEFAULT '' CHECK (length(hasil) <= 2000),
  dibuat_oleh UUID REFERENCES app_user(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Satu lomba per bulan (yang dibatalkan tidak dihitung).
CREATE UNIQUE INDEX IF NOT EXISTS mentoring_lomba_satu_per_bulan ON mentoring_lomba (periode_id, bulan) WHERE status <> 'BATAL';

-- H-15 dicek di database juga: tenggat lomba minimal 15 hari dari hari ini (Asia/Jakarta) saat dipilih
-- atau saat lombanya diganti. Status lain boleh diubah kapan saja.
CREATE OR REPLACE FUNCTION fn_mentoring_h15() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_tenggat DATE; v_jenis TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.lomba_id = OLD.lomba_id THEN RETURN NEW; END IF;
  SELECT tenggat, jenis INTO v_tenggat, v_jenis FROM lomba WHERE id = NEW.lomba_id;
  IF v_jenis IS DISTINCT FROM 'AKADEMIK' THEN
    RAISE EXCEPTION 'Mentoring hanya untuk lomba akademik' USING ERRCODE = 'check_violation';
  END IF;
  IF v_tenggat IS NULL OR v_tenggat < (now() AT TIME ZONE 'Asia/Jakarta')::date + 15 THEN
    RAISE EXCEPTION 'Tenggat lomba kurang dari 15 hari' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER trg_mentoring_h15 BEFORE INSERT OR UPDATE ON mentoring_lomba
  FOR EACH ROW EXECUTE FUNCTION fn_mentoring_h15();
CREATE OR REPLACE TRIGGER trg_updated_at_mentoring_lomba BEFORE UPDATE ON mentoring_lomba
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_mentoring_lomba AFTER INSERT OR UPDATE OR DELETE ON mentoring_lomba
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE mentoring_lomba ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON mentoring_lomba TO authenticated;
DROP POLICY IF EXISTS mentoring_lomba_select ON mentoring_lomba;
CREATE POLICY mentoring_lomba_select ON mentoring_lomba FOR SELECT USING (baca_ruang_dept('RND'));
DROP POLICY IF EXISTS mentoring_lomba_tulis ON mentoring_lomba;
CREATE POLICY mentoring_lomba_tulis ON mentoring_lomba FOR ALL
  USING (anggota_dept('RND') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('RND') AND periode_id = periode_aktif());

-- ---------------------------------------------------------------------------
-- topik_fgd
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS topik_fgd (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id     UUID NOT NULL REFERENCES periode(id),
  judul          TEXT NOT NULL CHECK (length(trim(judul)) BETWEEN 3 AND 300),
  latar          TEXT NOT NULL DEFAULT '' CHECK (length(latar) <= 3000),
  sumber_tautan  TEXT CHECK (sumber_tautan IS NULL OR (sumber_tautan ~ '^https?://' AND length(sumber_tautan) <= 1000)),
  sumber         TEXT NOT NULL DEFAULT '' CHECK (length(sumber) <= 100),
  status         TEXT NOT NULL DEFAULT 'USULAN' CHECK (status IN ('USULAN', 'DIPILIH', 'TERLAKSANA', 'BATAL')),
  tanggal_fgd    DATE,
  narasumber     TEXT NOT NULL DEFAULT '' CHECK (length(narasumber) <= 300),
  hasil          TEXT NOT NULL DEFAULT '' CHECK (length(hasil) <= 3000),
  dibuat_oleh    UUID REFERENCES app_user(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT topik_fgd_terlaksana CHECK (status <> 'TERLAKSANA' OR tanggal_fgd IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS topik_fgd_periode ON topik_fgd (periode_id, status, tanggal_fgd);
CREATE UNIQUE INDEX IF NOT EXISTS topik_fgd_sumber_unik ON topik_fgd (periode_id, sumber_tautan) WHERE sumber_tautan IS NOT NULL;

CREATE OR REPLACE TRIGGER trg_updated_at_topik_fgd BEFORE UPDATE ON topik_fgd
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_topik_fgd AFTER INSERT OR UPDATE OR DELETE ON topik_fgd
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE topik_fgd ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON topik_fgd TO authenticated;
DROP POLICY IF EXISTS topik_fgd_select ON topik_fgd;
CREATE POLICY topik_fgd_select ON topik_fgd FOR SELECT USING (baca_ruang_dept('RND'));
DROP POLICY IF EXISTS topik_fgd_tulis ON topik_fgd;
CREATE POLICY topik_fgd_tulis ON topik_fgd FOR ALL
  USING (anggota_dept('RND') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('RND') AND periode_id = periode_aktif());
