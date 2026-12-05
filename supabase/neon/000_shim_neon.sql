-- 000_shim_neon — pengganti hal yang di Supabase sudah tersedia otomatis, supaya migrasi 001–064
-- berjalan apa adanya di Neon (ADR-078). Dijalankan SEKALI sebelum migrasi, hanya di Neon:
--   npx tsx --env-file=.env.neon scripts/neon-shim.ts
-- Sengaja di luar supabase/migrations/: bila masuk ke sana, runner akan menjalankannya juga di
-- Supabase dan menimpa auth.uid() milik Supabase.
-- Idempotent.

-- 1. Skema `extensions` di search_path (001_extensions.sql memasang ekstensi ke sana).
CREATE SCHEMA IF NOT EXISTS extensions;
DO $$ BEGIN
  EXECUTE format('ALTER DATABASE %I SET search_path = "$user", public, extensions', current_database());
END $$;
SET search_path = "$user", public, extensions;

-- 2. Peran yang dirujuk GRANT/POLICY (Supabase: anon, authenticated, service_role).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS; END IF;
END $$;
-- Pemilik database boleh SET ROLE ke peran itu (uji RLS di supabase/tests memakainya).
DO $$ BEGIN
  EXECUTE format('GRANT anon, authenticated, service_role TO %I', current_user);
END $$;
GRANT USAGE ON SCHEMA public, extensions TO anon, authenticated, service_role;

-- 3. auth.uid(): id pengguna dari klaim JWT transaksi, sama persis dengan definisi Supabase.
--    Aplikasi memasang `request.jwt.claims` saat perlu (lapis RLS kedua; lapis pertama = guard aplikasi).
CREATE SCHEMA IF NOT EXISTS auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
CREATE OR REPLACE FUNCTION auth.role() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;
GRANT EXECUTE ON FUNCTION auth.uid(), auth.role() TO anon, authenticated, service_role;
