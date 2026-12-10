-- 068_rapat_daring — Rapat Daring HMIF Center (ADR-084).
--
-- Media rapat lewat Cloudflare Realtime SFU; sinyal (peserta, chat, reaksi, tangan, voting) disimpan di sini dan
-- diambil peramban dengan cek berkala. Semua tabel hanya diakses lewat server (RLS menyala tanpa policy,
-- hak klien dicabut). Audit (fn_audit) hanya di `rapat`: tabel sinyal ditulis setiap beberapa detik, dan
-- mengauditnya akan membanjiri audit_log tanpa nilai penelusuran.
-- Idempotent dari kosong.

CREATE TABLE IF NOT EXISTS rapat (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kode                 TEXT NOT NULL UNIQUE,
  periode_id           UUID NOT NULL REFERENCES periode(id),
  departemen_id        UUID REFERENCES departemen(id),
  judul                TEXT NOT NULL,
  dibuat_oleh          UUID NOT NULL REFERENCES app_user(id),
  status               TEXT NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'SELESAI')),
  catat                BOOLEAN NOT NULL DEFAULT false,
  pernah_catat         BOOLEAN NOT NULL DEFAULT false,
  jeda_ms              INTEGER NOT NULL,
  mulai_pada           TIMESTAMPTZ NOT NULL DEFAULT now(),
  selesai_pada         TIMESTAMPTZ,
  perkiraan_panggilan  INTEGER
);
CREATE INDEX IF NOT EXISTS rapat_status_mulai ON rapat (status, mulai_pada);

-- Revisi daftar peserta/voting dipisah dari `rapat` supaya kenaikannya tidak tercatat di audit.
CREATE TABLE IF NOT EXISTS rapat_sinyal (
  rapat_id  UUID PRIMARY KEY REFERENCES rapat(id) ON DELETE CASCADE,
  revisi    BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rapat_peserta (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rapat_id         UUID NOT NULL REFERENCES rapat(id) ON DELETE CASCADE,
  user_id          UUID REFERENCES app_user(id),
  nama             TEXT NOT NULL,
  peran            TEXT NOT NULL DEFAULT 'PESERTA' CHECK (peran IN ('HOST', 'COHOST', 'PESERTA')),
  status           TEXT NOT NULL CHECK (status IN ('LOBI', 'MASUK', 'KELUAR', 'DITOLAK')),
  mic              BOOLEAN NOT NULL DEFAULT false,
  kamera           BOOLEAN NOT NULL DEFAULT false,
  layar            BOOLEAN NOT NULL DEFAULT false,
  tangan_pada      TIMESTAMPTZ,
  dibisukan_pada   TIMESTAMPTZ,
  sesi_sfu         TEXT,
  trek             JSONB NOT NULL DEFAULT '[]'::jsonb,
  tamu_token_hash  TEXT,
  catat_didukung   BOOLEAN NOT NULL DEFAULT true,
  masuk_pada       TIMESTAMPTZ,
  keluar_pada      TIMESTAMPTZ,
  terakhir_aktif   TIMESTAMPTZ NOT NULL DEFAULT now(),
  detik_hadir      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (rapat_id, user_id)
);
CREATE INDEX IF NOT EXISTS rapat_peserta_status ON rapat_peserta (rapat_id, status);

CREATE TABLE IF NOT EXISTS rapat_pesan (
  id          BIGSERIAL PRIMARY KEY,
  rapat_id    UUID NOT NULL REFERENCES rapat(id) ON DELETE CASCADE,
  peserta_id  UUID REFERENCES rapat_peserta(id) ON DELETE SET NULL,
  jenis       TEXT NOT NULL CHECK (jenis IN ('CHAT', 'REAKSI', 'SISTEM')),
  isi         TEXT NOT NULL,
  dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rapat_pesan_urut ON rapat_pesan (rapat_id, id);

CREATE TABLE IF NOT EXISTS rapat_voting (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rapat_id    UUID NOT NULL REFERENCES rapat(id) ON DELETE CASCADE,
  pertanyaan  TEXT NOT NULL,
  opsi        JSONB NOT NULL,
  terbuka     BOOLEAN NOT NULL DEFAULT true,
  dibuat_pada TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rapat_voting_rapat ON rapat_voting (rapat_id);

CREATE TABLE IF NOT EXISTS rapat_suara (
  voting_id   UUID NOT NULL REFERENCES rapat_voting(id) ON DELETE CASCADE,
  peserta_id  UUID NOT NULL REFERENCES rapat_peserta(id) ON DELETE CASCADE,
  opsi        INTEGER NOT NULL,
  PRIMARY KEY (voting_id, peserta_id)
);

CREATE TABLE IF NOT EXISTS rapat_transkrip (
  id          BIGSERIAL PRIMARY KEY,
  rapat_id    UUID NOT NULL REFERENCES rapat(id) ON DELETE CASCADE,
  peserta_id  UUID REFERENCES rapat_peserta(id) ON DELETE SET NULL,
  teks        TEXT NOT NULL,
  mulai_pada  TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS rapat_transkrip_urut ON rapat_transkrip (rapat_id, mulai_pada);

CREATE TABLE IF NOT EXISTS rapat_hasil (
  rapat_id      UUID PRIMARY KEY REFERENCES rapat(id) ON DELETE CASCADE,
  ringkasan     TEXT NOT NULL,
  keputusan     JSONB NOT NULL DEFAULT '[]'::jsonb,
  action_items  JSONB NOT NULL DEFAULT '[]'::jsonb,
  penyedia      TEXT,
  dibuat_pada   TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'rapat', 'rapat_sinyal', 'rapat_peserta', 'rapat_pesan', 'rapat_voting', 'rapat_suara', 'rapat_transkrip', 'rapat_hasil'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
  END LOOP;
END $$;
REVOKE ALL ON SEQUENCE rapat_pesan_id_seq, rapat_transkrip_id_seq FROM anon, authenticated;

CREATE OR REPLACE TRIGGER trg_audit_rapat
  AFTER INSERT OR UPDATE OR DELETE ON rapat
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
