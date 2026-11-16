-- 056_departemen_eksternal — fitur khusus Departemen Eksternal (ADR-067, docs/ai/FITUR_DEPARTEMEN.md).
--
--   mitra_perusahaan  perusahaan yang pernah dikunjungi atau direkomendasikan (company visit, sponsor).
--   bukti_kampus      bukti kampus lain pernah company visit / disponsori perusahaan itu, dengan tautan.
--                     Rekomendasi sponsor WAJIB punya bukti; tautan dicek server (lib/radar/validator.ts).
--   arsip_proposal    arsip proposal sponsor, studi banding, company visit (berkas privat di storage).
--
-- Pengurus Eksternal menulis; pengurusnya, Ketua, dan Wakil membaca (predikat migrasi 055).
-- Idempotent dari kosong.

CREATE TABLE IF NOT EXISTS mitra_perusahaan (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id      UUID NOT NULL REFERENCES periode(id),
  nama            TEXT NOT NULL CHECK (length(trim(nama)) BETWEEN 2 AND 200),
  lokasi          TEXT NOT NULL DEFAULT '' CHECK (length(lokasi) <= 200),
  bidang          TEXT NOT NULL DEFAULT '' CHECK (length(bidang) <= 200),
  situs           TEXT CHECK (situs IS NULL OR (situs ~ '^https?://' AND length(situs) <= 500)),
  -- Kontak resmi publik saja (email/telepon korporat), bukan kontak pribadi (keputusan pemilik).
  narahubung      TEXT NOT NULL DEFAULT '' CHECK (length(narahubung) <= 500),
  catatan         TEXT NOT NULL DEFAULT '' CHECK (length(catatan) <= 2000),
  -- DIKUNJUNGI: sudah pernah company visit HMIF. REKOMENDASI: calon tujuan.
  status          TEXT NOT NULL DEFAULT 'REKOMENDASI' CHECK (status IN ('DIKUNJUNGI', 'REKOMENDASI')),
  tanggal_kunjungan DATE,
  untuk_comvis    BOOLEAN NOT NULL DEFAULT true,
  untuk_sponsor   BOOLEAN NOT NULL DEFAULT false,
  -- MANUAL: diisi pengurus. KANDIDAT_AI: ditemukan Radar, belum dicek manusia.
  asal            TEXT NOT NULL DEFAULT 'MANUAL' CHECK (asal IN ('MANUAL', 'KANDIDAT_AI')),
  dibuat_oleh     UUID REFERENCES app_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mitra_kunjungan_bertanggal CHECK (status = 'DIKUNJUNGI' OR tanggal_kunjungan IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS mitra_perusahaan_unik ON mitra_perusahaan (periode_id, lower(nama));

CREATE TABLE IF NOT EXISTS bukti_kampus (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  mitra_id        UUID NOT NULL REFERENCES mitra_perusahaan(id) ON DELETE CASCADE,
  jenis           TEXT NOT NULL CHECK (jenis IN ('COMVIS', 'SPONSOR')),
  kampus          TEXT NOT NULL CHECK (length(trim(kampus)) BETWEEN 2 AND 200),
  keterangan      TEXT NOT NULL DEFAULT '' CHECK (length(keterangan) <= 500),
  tautan          TEXT NOT NULL CHECK (tautan ~ '^https?://' AND length(tautan) <= 1000),
  -- Putusan validator: LULUS (nama perusahaan & kampus tertulis di sumber), PERLU_CEK_MANUAL (sumber
  -- tidak terbuka otomatis), TERVERIFIKASI (pengurus sudah membuka dan mengonfirmasi).
  status          TEXT NOT NULL CHECK (status IN ('LULUS', 'PERLU_CEK_MANUAL', 'TERVERIFIKASI')),
  validasi        JSONB,
  dibuat_oleh     UUID REFERENCES app_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bukti_kampus_mitra ON bukti_kampus (mitra_id, jenis);

CREATE TABLE IF NOT EXISTS arsip_proposal (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  periode_id      UUID NOT NULL REFERENCES periode(id),
  jenis           TEXT NOT NULL CHECK (jenis IN ('SPONSOR', 'STUDI_BANDING', 'COMPANY_VISIT')),
  judul           TEXT NOT NULL CHECK (length(trim(judul)) BETWEEN 3 AND 300),
  tujuan          TEXT NOT NULL DEFAULT '' CHECK (length(tujuan) <= 300),
  tanggal         DATE,
  storage_key     TEXT NOT NULL CHECK (storage_key ~ '^arsip-proposal/[0-9a-f-]{36}\.(pdf|docx)$'),
  mime            TEXT NOT NULL CHECK (mime IN ('application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  ukuran          INTEGER NOT NULL CHECK (ukuran > 0 AND ukuran <= 15728640),
  nama_berkas     TEXT NOT NULL CHECK (length(nama_berkas) BETWEEN 1 AND 255),
  dibuat_oleh     UUID REFERENCES app_user(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS arsip_proposal_periode ON arsip_proposal (periode_id, jenis, created_at DESC);

CREATE OR REPLACE TRIGGER trg_updated_at_mitra_perusahaan BEFORE UPDATE ON mitra_perusahaan
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_updated_at_bukti_kampus BEFORE UPDATE ON bukti_kampus
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_mitra_perusahaan AFTER INSERT OR UPDATE OR DELETE ON mitra_perusahaan
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE OR REPLACE TRIGGER trg_audit_bukti_kampus AFTER INSERT OR UPDATE OR DELETE ON bukti_kampus
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE OR REPLACE TRIGGER trg_audit_arsip_proposal AFTER INSERT OR UPDATE OR DELETE ON arsip_proposal
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE mitra_perusahaan ENABLE ROW LEVEL SECURITY;
ALTER TABLE bukti_kampus ENABLE ROW LEVEL SECURITY;
ALTER TABLE arsip_proposal ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON mitra_perusahaan, bukti_kampus, arsip_proposal TO authenticated;

-- Riwayat kunjungan lintas periode tetap terbaca (arsip, INV-08: baca saja); tulis hanya periode aktif.
DROP POLICY IF EXISTS mitra_select ON mitra_perusahaan;
CREATE POLICY mitra_select ON mitra_perusahaan FOR SELECT USING (baca_ruang_dept('EKS'));
DROP POLICY IF EXISTS mitra_tulis ON mitra_perusahaan;
CREATE POLICY mitra_tulis ON mitra_perusahaan FOR ALL
  USING (anggota_dept('EKS') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('EKS') AND periode_id = periode_aktif());

DROP POLICY IF EXISTS bukti_select ON bukti_kampus;
CREATE POLICY bukti_select ON bukti_kampus FOR SELECT USING (baca_ruang_dept('EKS'));
DROP POLICY IF EXISTS bukti_tulis ON bukti_kampus;
CREATE POLICY bukti_tulis ON bukti_kampus FOR ALL
  USING (anggota_dept('EKS') AND EXISTS (SELECT 1 FROM mitra_perusahaan m WHERE m.id = mitra_id AND m.periode_id = periode_aktif()))
  WITH CHECK (anggota_dept('EKS') AND EXISTS (SELECT 1 FROM mitra_perusahaan m WHERE m.id = mitra_id AND m.periode_id = periode_aktif()));

DROP POLICY IF EXISTS arsip_select ON arsip_proposal;
CREATE POLICY arsip_select ON arsip_proposal FOR SELECT USING (baca_ruang_dept('EKS'));
DROP POLICY IF EXISTS arsip_tulis ON arsip_proposal;
CREATE POLICY arsip_tulis ON arsip_proposal FOR ALL
  USING (anggota_dept('EKS') AND periode_id = periode_aktif())
  WITH CHECK (anggota_dept('EKS') AND periode_id = periode_aktif());
