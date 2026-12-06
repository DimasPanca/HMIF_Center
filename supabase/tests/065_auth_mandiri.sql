-- Test migrasi 065 — kredensial dan sesi login mandiri (ADR-078).
--   1. Pengguna masuk (authenticated) tidak bisa membaca hash password atau sesi siapa pun.
--   2. Format hash dan token dijaga CHECK.
--   3. Menghapus app_user ikut menghapus kredensial dan sesinya.
--   4. sesi_login_bersihkan() hanya membuang sesi kedaluwarsa.

DO $$
DECLARE
  v_user UUID := gen_random_uuid();
  v_n INT;
  v_ditolak BOOLEAN;
BEGIN
  INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
    VALUES (v_user, 'Auth Uji 065', '7737065001', 'auth065@uji.test', true);
  INSERT INTO kredensial (user_id, password_hash)
    VALUES (v_user, 'scrypt$16384$8$1$c2FsdHNhbHRzYWx0c2FsdA==$aGFzaGhhc2hoYXNoaGFzaA==');
  INSERT INTO sesi_login (token_hash, user_id, kedaluwarsa_at)
    VALUES (repeat('a', 64), v_user, now() + interval '7 days'),
           (repeat('b', 64), v_user, now() - interval '1 day');

  -- 1. Tidak terbaca peran authenticated.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_ditolak := false;
  BEGIN
    SELECT count(*)::INT INTO v_n FROM kredensial;
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Pengguna masuk BISA membaca tabel kredensial';
  v_ditolak := false;
  BEGIN
    SELECT count(*)::INT INTO v_n FROM sesi_login;
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Pengguna masuk BISA membaca tabel sesi_login';
  EXECUTE 'RESET ROLE';

  -- 2. Format.
  v_ditolak := false;
  BEGIN
    INSERT INTO kredensial (user_id, password_hash) VALUES (v_user, 'password-polos');
  EXCEPTION WHEN check_violation OR unique_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Password polos DITERIMA sebagai hash';
  v_ditolak := false;
  BEGIN
    INSERT INTO sesi_login (token_hash, user_id, kedaluwarsa_at) VALUES ('token-mentah', v_user, now());
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Token mentah DITERIMA sebagai token_hash';

  -- 4. Pembersih.
  SELECT sesi_login_bersihkan() INTO v_n;
  ASSERT v_n >= 1, 'Sesi kedaluwarsa tidak dibersihkan';
  SELECT count(*)::INT INTO v_n FROM sesi_login WHERE user_id = v_user;
  ASSERT v_n = 1, format('Sesi aktif ikut terhapus atau sesi lama tersisa (%s)', v_n);

  -- 3. Kaskade. Klaim dikosongkan dulu: trigger audit mencatat pelaku = sub, dan pelaku yang sedang
  -- dihapus akan melanggar FK audit_log.user_id.
  PERFORM set_config('request.jwt.claims', '', true);
  DELETE FROM app_user WHERE id = v_user;
  SELECT count(*)::INT INTO v_n FROM kredensial WHERE user_id = v_user;
  ASSERT v_n = 0, 'Kredensial tidak ikut terhapus bersama app_user';
  SELECT count(*)::INT INTO v_n FROM sesi_login WHERE user_id = v_user;
  ASSERT v_n = 0, 'Sesi tidak ikut terhapus bersama app_user';

  RAISE NOTICE 'OK 065_auth_mandiri - kredensial & sesi tertutup, kaskade, pembersih';
END $$;
