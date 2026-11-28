-- 058_departemen_mikat — pendataan bakat Departemen Minat dan Bakat (ADR-069, docs/ai/FITUR_DEPARTEMEN.md).
--
--   bakat   isian form publik /bakat (disebar per angkatan, tanpa akun): nama, NIM, angkatan, bidang,
--           prestasi, portofolio, individu atau tim (dengan anggota), kontak opsional. Pengurus Minat dan
--           Bakat menindaklanjuti (sudah/belum dihubungi, catatan, siapa yang menghubungi).
--
-- Lomba non-akademik memakai tabel `lomba` jenis NON_AKADEMIK (migrasi 055); tidak ada perubahan di sana.
-- Idempotent dari kosong.

CREATE TABLE IF NOT EXISTS bakat (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id      UUID NOT NULL REFERENCES periode(id),
  nama            TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 2 AND 200),
  nim             TEXT NOT NULL CHECK (nim ~ '^\d{8,12}$'),
  angkatan        INT NOT NULL CHECK (angkatan BETWEEN 1990 AND 2100),
  bidang          TEXT NOT NULL CHECK (bidang IN ('OLAHRAGA', 'ESPORT', 'SENI_MUSIK', 'SENI_RUPA_DESAIN',
                                                  'FOTOGRAFI_VIDEO', 'MENULIS', 'LAINNYA')),
  -- Cabang yang lebih rinci, mis. "Futsal", "Mobile Legends", "Vokal".
  cabang          TEXT NOT NULL DEFAULT '' CHECK (length(cabang) <= 100),
  bentuk          TEXT NOT NULL DEFAULT 'INDIVIDU' CHECK (bentuk IN ('INDIVIDU', 'TIM')),
  nama_tim        TEXT NOT NULL DEFAULT '' CHECK (length(nama_tim) <= 100),
  -- [{ "nama": "...", "nim": "..." }], tanpa pengisi sendiri; hanya untuk bentuk TIM.
  anggota         JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(anggota) = 'array' AND jsonb_array_length(anggota) <= 15),
  prestasi        TEXT NOT NULL DEFAULT '' CHECK (length(prestasi) <= 2000),
  portofolio      TEXT CHECK (portofolio IS NULL OR (portofolio ~ '^https?://' AND length(portofolio) <= 500)),
  kontak          TEXT NOT NULL DEFAULT '' CHECK (length(kontak) <= 100),
  status          TEXT NOT NULL DEFAULT 'BELUM' CHECK (status IN ('BELUM', 'SUDAH')),
  catatan         TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 1000),
  dihubungi_oleh  UUID REFERENCES app_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT bakat_tim CHECK (bentuk = 'TIM' OR (jsonb_array_length(anggota) = 0 AND nama_tim = ''))
);
-- Satu NIM satu isian per bidang dan cabang per periode (kirim ganda tidak menggandakan baris).
CREATE UNIQUE INDEX IF NOT EXISTS bakat_unik ON bakat (periode_id, nim, bidang, lower(cabang));
CREATE INDEX IF NOT EXISTS bakat_periode ON bakat (periode_id, created_at DESC);

-- Sengaja tanpa trigger fn_audit: baris berisi nama, NIM, dan kontak yang akan terbaca Admin di audit
-- log. Perubahan tindak lanjut dan penghapusan dicatat aplikasi sebagai ringkasan tanpa isi (ADR-069).
CREATE OR REPLACE TRIGGER trg_updated_at_bakat BEFORE UPDATE ON bakat
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

ALTER TABLE bakat ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE, DELETE ON bakat TO authenticated;
-- Tidak ada INSERT untuk authenticated: isian masuk lewat rute publik (konteks layanan) saja.
DROP POLICY IF EXISTS bakat_select ON bakat;
CREATE POLICY bakat_select ON bakat FOR SELECT USING (baca_ruang_dept('MIKAT'));
DROP POLICY IF EXISTS bakat_ubah ON bakat;
CREATE POLICY bakat_ubah ON bakat FOR UPDATE
  USING (anggota_dept('MIKAT') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('MIKAT') AND periode_id = periode_aktif());
DROP POLICY IF EXISTS bakat_hapus ON bakat;
CREATE POLICY bakat_hapus ON bakat FOR DELETE
  USING (anggota_dept('MIKAT') AND periode_id = periode_aktif());
