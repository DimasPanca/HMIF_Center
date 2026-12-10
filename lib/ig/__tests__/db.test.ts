/**
 * Semua test DB Instagram (ADR-085) dalam satu berkas agar berjalan berurutan: ketiganya berbagi baris
 * kunci tunggal `ig_status` dan antrean global, sehingga berkas terpisah yang paralel saling mengklaim.
 * Hanya hmif_uji: `npm run uji -- npx vitest run lib/ig/__tests__/db.test.ts`.
 */
import './migrasi-db.suite';
import './antrean-db.suite';
import './jalan-db.suite';
import './panel-db.suite';
