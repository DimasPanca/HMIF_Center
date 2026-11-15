-- 055_departemen_internal — fitur khusus Departemen Internal (ADR-066, docs/ai/FITUR_DEPARTEMEN.md).
--
--   aspirasi        aspirasi KBM Informatika lewat form publik anonim. Isi dan kontak DIENKRIPSI di
--                   aplikasi (AES-256-GCM); database hanya menyimpan sandinya. Hanya Kadept Internal
--                   dan Ketua yang boleh membaca: Admin, BPH, Wakil, Sekum tidak.
--   evaluasi_rapat  catatan evaluasi rapat departemen lain, diisi anggota Internal.
--   lomba           info lomba (dipakai bersama Internal, RnD, Minat dan Bakat lewat kolom `jenis`).
--   wisudawan       daftar wisudawan per gelombang untuk proker penjemputan wisudawan.
--
-- Semua ditulis lewat server (Prisma, di dalam withAuditContext); RLS di bawah adalah lapis kedua.
-- Idempotent dari kosong.

-- ---------------------------------------------------------------------------
-- Predikat
-- ---------------------------------------------------------------------------

-- Kode departemen pengguna pada periode aktif ('INT', 'EKS', ...).
CREATE OR REPLACE FUNCTION my_departemen_kode() RETURNS TEXT[] AS $$
  SELECT COALESCE(array_agg(DISTINCT d.kode), ARRAY[]::TEXT[])
  FROM departemen d WHERE d.id = ANY(my_departemen());
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Pengurus departemen `p_kode` (Kadept atau Anggota) di periode aktif.
CREATE OR REPLACE FUNCTION anggota_dept(p_kode TEXT) RETURNS BOOLEAN AS $$
  SELECT has_role('KADEPT', 'ANGGOTA') AND p_kode = ANY(my_departemen_kode());
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Pembaca Ruang Departemen `p_kode`: pengurusnya, ditambah Ketua dan Wakil (keputusan pemilik).
CREATE OR REPLACE FUNCTION baca_ruang_dept(p_kode TEXT) RETURNS BOOLEAN AS $$
  SELECT anggota_dept(p_kode) OR has_role('KETUA', 'WAKIL');
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Pembaca aspirasi: HANYA Kadept Internal dan Ketua.
CREATE OR REPLACE FUNCTION baca_aspirasi() RETURNS BOOLEAN AS $$
  SELECT has_role('KETUA') OR (has_role('KADEPT') AND 'INT' = ANY(my_departemen_kode()));
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- ---------------------------------------------------------------------------
-- aspirasi
-- ---------------------------------------------------------------------------
-- Sengaja TANPA trigger fn_audit: audit log dapat dibaca Admin, dan baris audit akan memuat isinya.
-- Perubahan status dicatat aplikasi ke audit_log tanpa isi (lihat lib/departemen/internal/aspirasi.ts).
-- Tidak ada kolom pengirim, IP, atau user agent.

CREATE TABLE IF NOT EXISTS aspirasi (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id       UUID NOT NULL REFERENCES periode(id),
  -- `v1.<iv>.<tag>.<data>` base64url; ditulis lib/departemen/internal/sandi.ts.
  isi_sandi        TEXT NOT NULL CHECK (isi_sandi ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  kontak_sandi     TEXT CHECK (kontak_sandi IS NULL OR kontak_sandi ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  kategori         TEXT NOT NULL DEFAULT 'UMUM'
                   CHECK (kategori IN ('AKADEMIK', 'FASILITAS', 'ORGANISASI', 'KEMAHASISWAAN', 'UMUM')),
  status           TEXT NOT NULL DEFAULT 'BARU' CHECK (status IN ('BARU', 'DIBACA', 'DITINDAKLANJUTI', 'SELESAI')),
  catatan_sandi    TEXT CHECK (catatan_sandi IS NULL OR catatan_sandi ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS aspirasi_periode ON aspirasi (periode_id, created_at DESC);

CREATE OR REPLACE TRIGGER trg_updated_at_aspirasi BEFORE UPDATE ON aspirasi
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

ALTER TABLE aspirasi ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON aspirasi TO authenticated;
DROP POLICY IF EXISTS aspirasi_select ON aspirasi;
CREATE POLICY aspirasi_select ON aspirasi FOR SELECT USING (baca_aspirasi());
DROP POLICY IF EXISTS aspirasi_update ON aspirasi;
CREATE POLICY aspirasi_update ON aspirasi FOR UPDATE
  USING (baca_aspirasi() AND periode_id = periode_aktif())
  WITH CHECK (baca_aspirasi() AND periode_id = periode_aktif());

-- ---------------------------------------------------------------------------
-- evaluasi_rapat
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS evaluasi_rapat (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id      UUID NOT NULL REFERENCES periode(id),
  departemen_id   UUID NOT NULL REFERENCES departemen(id),
  tempat          TEXT NOT NULL CHECK (length(trim(tempat)) BETWEEN 2 AND 200),
  tanggal         DATE NOT NULL,
  poin            TEXT NOT NULL CHECK (length(trim(poin)) BETWEEN 3 AND 5000),
  catatan         TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 5000),
  dibuat_oleh     UUID NOT NULL REFERENCES app_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS evaluasi_rapat_periode ON evaluasi_rapat (periode_id, tanggal DESC);

CREATE OR REPLACE TRIGGER trg_updated_at_evaluasi_rapat BEFORE UPDATE ON evaluasi_rapat
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_evaluasi_rapat AFTER INSERT OR UPDATE OR DELETE ON evaluasi_rapat
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE evaluasi_rapat ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON evaluasi_rapat TO authenticated;
DROP POLICY IF EXISTS evaluasi_rapat_select ON evaluasi_rapat;
CREATE POLICY evaluasi_rapat_select ON evaluasi_rapat FOR SELECT USING (baca_ruang_dept('INT'));
DROP POLICY IF EXISTS evaluasi_rapat_insert ON evaluasi_rapat;
CREATE POLICY evaluasi_rapat_insert ON evaluasi_rapat FOR INSERT
  WITH CHECK (anggota_dept('INT') AND dibuat_oleh = auth.uid() AND periode_id = periode_aktif());
DROP POLICY IF EXISTS evaluasi_rapat_ubah ON evaluasi_rapat;
CREATE POLICY evaluasi_rapat_ubah ON evaluasi_rapat FOR UPDATE
  USING (periode_id = periode_aktif() AND (dibuat_oleh = auth.uid() OR (has_role('KADEPT') AND anggota_dept('INT'))))
  WITH CHECK (periode_id = periode_aktif());
DROP POLICY IF EXISTS evaluasi_rapat_hapus ON evaluasi_rapat;
CREATE POLICY evaluasi_rapat_hapus ON evaluasi_rapat FOR DELETE
  USING (periode_id = periode_aktif() AND (dibuat_oleh = auth.uid() OR (has_role('KADEPT') AND anggota_dept('INT'))));

-- ---------------------------------------------------------------------------
-- lomba (bersama: Internal = AKADEMIK, Minat dan Bakat = NON_AKADEMIK, RnD memilih untuk mentoring)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS lomba (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id      UUID NOT NULL REFERENCES periode(id),
  jenis           TEXT NOT NULL CHECK (jenis IN ('AKADEMIK', 'NON_AKADEMIK')),
  nama            TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 3 AND 300),
  kategori        TEXT NOT NULL DEFAULT 'Nasional' CHECK (kategori IN ('Internasional', 'Nasional', 'Regional', 'Lokal')),
  bidang          TEXT NOT NULL DEFAULT '' CHECK (length(bidang) <= 200),
  penyelenggara   TEXT NOT NULL DEFAULT '' CHECK (length(penyelenggara) <= 300),
  keterangan      TEXT NOT NULL DEFAULT '' CHECK (length(keterangan) <= 3000),
  tenggat         DATE,
  -- Teks tenggat apa adanya dari sumber, mis. "8 Nov 2026, 23.59 WIB (Batch 1)".
  tenggat_teks    TEXT NOT NULL DEFAULT '' CHECK (length(tenggat_teks) <= 200),
  tautan          TEXT NOT NULL CHECK (tautan ~ '^https?://' AND length(tautan) <= 1000),
  catatan         TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 2000),
  -- MANUAL: diisi pengurus. KANDIDAT_AI: ditemukan Radar, belum dicek. TERVERIFIKASI: sudah dicek pengurus.
  status          TEXT NOT NULL DEFAULT 'MANUAL' CHECK (status IN ('MANUAL', 'KANDIDAT_AI', 'TERVERIFIKASI', 'DITOLAK')),
  -- Hasil lib/radar/validator.ts terakhir (putusan, alasan, bukti).
  validasi        JSONB,
  dibuat_oleh     UUID REFERENCES app_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lomba_periode_jenis ON lomba (periode_id, jenis, tenggat);
CREATE UNIQUE INDEX IF NOT EXISTS lomba_unik ON lomba (periode_id, jenis, lower(nama), tautan);

CREATE OR REPLACE TRIGGER trg_updated_at_lomba BEFORE UPDATE ON lomba
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_lomba AFTER INSERT OR UPDATE OR DELETE ON lomba
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE lomba ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON lomba TO authenticated;
-- Info lomba bukan rahasia: semua pengurus aktif boleh membaca (berguna untuk seluruh KBM).
DROP POLICY IF EXISTS lomba_select ON lomba;
CREATE POLICY lomba_select ON lomba FOR SELECT USING (cardinality(auth_roles()) > 0);
DROP POLICY IF EXISTS lomba_tulis ON lomba;
CREATE POLICY lomba_tulis ON lomba FOR ALL
  USING (periode_id = periode_aktif() AND (
    (jenis = 'AKADEMIK' AND (anggota_dept('INT') OR anggota_dept('RND'))) OR
    (jenis = 'NON_AKADEMIK' AND anggota_dept('MIKAT'))))
  WITH CHECK (periode_id = periode_aktif() AND (
    (jenis = 'AKADEMIK' AND (anggota_dept('INT') OR anggota_dept('RND'))) OR
    (jenis = 'NON_AKADEMIK' AND anggota_dept('MIKAT'))));

-- ---------------------------------------------------------------------------
-- wisudawan
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS wisudawan (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id      UUID NOT NULL REFERENCES periode(id),
  -- Kode gelombang dari situs wisuda, mis. "2026-7".
  gelombang       TEXT NOT NULL CHECK (gelombang ~ '^\d{4}-\d{1,2}$'),
  nama            TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 2 AND 200),
  jenis_kelamin   TEXT CHECK (jenis_kelamin IS NULL OR jenis_kelamin IN ('Laki-laki', 'Perempuan')),
  angkatan        INT CHECK (angkatan IS NULL OR angkatan BETWEEN 1990 AND 2100),
  kontak          TEXT NOT NULL DEFAULT '' CHECK (length(kontak) <= 200),
  status          TEXT NOT NULL DEFAULT 'BELUM' CHECK (status IN ('BELUM', 'SUDAH', 'TIDAK_TERJANGKAU')),
  catatan         TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 1000),
  dihubungi_oleh  UUID REFERENCES app_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wisudawan_unik ON wisudawan (periode_id, gelombang, lower(nama));

CREATE OR REPLACE TRIGGER trg_updated_at_wisudawan BEFORE UPDATE ON wisudawan
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_wisudawan AFTER INSERT OR UPDATE OR DELETE ON wisudawan
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE wisudawan ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON wisudawan TO authenticated;
DROP POLICY IF EXISTS wisudawan_select ON wisudawan;
CREATE POLICY wisudawan_select ON wisudawan FOR SELECT USING (baca_ruang_dept('INT'));
DROP POLICY IF EXISTS wisudawan_tulis ON wisudawan;
CREATE POLICY wisudawan_tulis ON wisudawan FOR ALL
  USING (anggota_dept('INT') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('INT') AND periode_id = periode_aktif());
