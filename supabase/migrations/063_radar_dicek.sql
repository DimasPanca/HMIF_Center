-- 063_radar_dicek — tautan yang sudah dibuka radar otomatis (ADR-076).
--
-- Radar sponsor membaca puluhan tulisan dari situs kampus/himpunan setiap hari. Tulisan yang sudah
-- dibuka (berbukti atau tidak) dicatat di sini supaya putaran berikutnya tidak membukanya lagi dan
-- bisa menjangkau tulisan lain. Hanya URL publik dan waktu; tidak ada data pribadi.
-- Hanya diakses server (konteks layanan); tidak ada hak untuk pengguna masuk.
-- Idempotent dari kosong.

CREATE TABLE IF NOT EXISTS radar_dicek (
  tautan     TEXT PRIMARY KEY CHECK (tautan ~ '^https?://' AND length(tautan) <= 1000),
  jenis      TEXT NOT NULL CHECK (jenis IN ('SPONSOR', 'LOMBA')),
  temuan     INT NOT NULL DEFAULT 0 CHECK (temuan >= 0),
  dicek_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS radar_dicek_waktu ON radar_dicek (jenis, dicek_at);

ALTER TABLE radar_dicek ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_dicek FROM authenticated, anon;
