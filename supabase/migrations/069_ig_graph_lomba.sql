-- 069_ig_graph_lomba — Info lomba dari Instagram Graph API resmi (ADR-085).
--
-- 1. Kolom detail lomba (keputusan pemilik: kolom, bukan teks keterangan).
-- 2. Antrean postingan Instagram yang persisten: setiap postingan yang sudah diambil dari Business Discovery
--    disimpan dulu, lalu diproses satu per satu dengan checkpoint, sehingga fungsi yang terpotong tidak
--    menghilangkan apa pun. Caption dan URL media dikosongkan begitu selesai; baris dihapus cron setelah 90 hari.
-- Tabel ig_* hanya diakses lewat server (RLS menyala tanpa policy, hak klien dicabut), seperti 068.
-- Idempotent dari kosong.

-- ---------------------------------------------------------------------------
-- lomba: kolom detail
-- ---------------------------------------------------------------------------
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS buka_daftar      DATE;
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS pelaksanaan      DATE;
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS pelaksanaan_teks TEXT CHECK (length(pelaksanaan_teks) <= 200);
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS biaya            TEXT CHECK (length(biaya) <= 200);
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS hadiah           TEXT CHECK (length(hadiah) <= 500);
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS format           TEXT CHECK (format IN ('ONLINE', 'OFFLINE', 'HIBRIDA'));
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS lokasi           TEXT CHECK (length(lokasi) <= 200);
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS sasaran          TEXT CHECK (length(sasaran) <= 300);
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS tema             TEXT CHECK (length(tema) <= 300);
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS tautan_panduan   TEXT CHECK (tautan_panduan ~ '^https?://' AND length(tautan_panduan) <= 1000);
ALTER TABLE lomba ADD COLUMN IF NOT EXISTS edisi            TEXT CHECK (length(edisi) <= 50);

-- ---------------------------------------------------------------------------
-- Akun sumber (dikelola pengurus Internal/RnD/Minat Bakat dari tab Lomba)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ig_akun_sumber (
  username            TEXT PRIMARY KEY CHECK (username ~ '^[a-z0-9._]{1,30}$'),
  aktif               BOOLEAN NOT NULL DEFAULT true,
  ditambah_oleh       UUID REFERENCES app_user(id),
  -- Checkpoint: waktu postingan terbaru yang sudah masuk antrean.
  kursor_baru         TIMESTAMPTZ,
  pertama_selesai     BOOLEAN NOT NULL DEFAULT false,
  terakhir_ambil_ok   TIMESTAMPTZ,
  terakhir_galat      TEXT CHECK (length(terakhir_galat) <= 500),
  terakhir_galat_pada TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_updated_at_ig_akun_sumber BEFORE UPDATE ON ig_akun_sumber
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
CREATE OR REPLACE TRIGGER trg_audit_ig_akun_sumber AFTER INSERT OR UPDATE OR DELETE ON ig_akun_sumber
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

INSERT INTO ig_akun_sumber (username) VALUES ('infolomba'), ('csrelatedcompetitions')
ON CONFLICT (username) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Antrean postingan (satu baris per postingan; kode = kode permalink, sama dengan validasi.pos_ig ADR-083)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ig_antrean (
  kode          TEXT PRIMARY KEY CHECK (kode ~ '^[A-Za-z0-9_-]{1,40}$'),
  media_id      TEXT NOT NULL,
  akun          TEXT NOT NULL,
  permalink     TEXT NOT NULL CHECK (permalink ~ '^https://'),
  waktu_pos     TIMESTAMPTZ NOT NULL,
  caption       TEXT NOT NULL DEFAULT '' CHECK (length(caption) <= 5000),
  -- {"jenis": "IMAGE"|"VIDEO"|"CAROUSEL_ALBUM", "gambar": [url ≤3]}; URL CDN kedaluwarsa, dikosongkan saat selesai.
  media         JSONB NOT NULL DEFAULT '{}'::jsonb,
  hash_caption  TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'ANTRE'
                CHECK (status IN ('ANTRE', 'DIPROSES', 'SELESAI', 'GAGAL', 'KEDALUWARSA')),
  hasil         TEXT CHECK (hasil IN ('LOMBA_BARU', 'DIPERBARUI', 'PERPANJANG', 'REPOST', 'BUKAN_LOMBA', 'TENGGAT_LEWAT', 'DUPLIKAT')),
  lomba_id      UUID REFERENCES lomba(id) ON DELETE SET NULL,
  percobaan     INTEGER NOT NULL DEFAULT 0,
  galat         TEXT CHECK (length(galat) <= 500),
  pakai_visi    BOOLEAN NOT NULL DEFAULT false,
  diklaim_pada  TIMESTAMPTZ,
  selesai_pada  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ig_antrean_status ON ig_antrean (status, waktu_pos);
CREATE INDEX IF NOT EXISTS ig_antrean_hash ON ig_antrean (hash_caption) WHERE hash_caption <> '';

-- ---------------------------------------------------------------------------
-- Status (satu baris): kunci jalan, token, pemakaian Meta, jeda pembatasan
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ig_status (
  id                      INTEGER PRIMARY KEY CHECK (id = 1),
  berjalan_sejak          TIMESTAMPTZ,
  jalan_terakhir          JSONB,
  ambil_terakhir_ok       TIMESTAMPTZ,
  token_berlaku_sampai    TIMESTAMPTZ,
  -- true = token tidak kedaluwarsa (expires_at 0); diisi pemeriksaan debug_token.
  token_abadi             BOOLEAN,
  token_akses_data_sampai TIMESTAMPTZ,
  token_sah               BOOLEAN,
  token_diperiksa_pada    TIMESTAMPTZ,
  token_galat             TEXT CHECK (length(token_galat) <= 500),
  pakai_meta              JSONB,
  jeda_sampai             TIMESTAMPTZ,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO ig_status (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Pemakaian harian (panel)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ig_pemakaian_harian (
  tanggal        DATE PRIMARY KEY,
  panggilan_meta INTEGER NOT NULL DEFAULT 0,
  gagal_meta     INTEGER NOT NULL DEFAULT 0,
  panggilan_ai   INTEGER NOT NULL DEFAULT 0,
  visi           INTEGER NOT NULL DEFAULT 0,
  gagal_ai       INTEGER NOT NULL DEFAULT 0
);

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['ig_akun_sumber', 'ig_antrean', 'ig_status', 'ig_pemakaian_harian'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
  END LOOP;
END $$;
