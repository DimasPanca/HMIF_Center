-- Test migrasi 067 — penanda wajib ganti password setelah reset Admin (ADR-081).
--   1. Kolom ada, NOT NULL, bawaan false untuk baris lama dan baru.
--   2. Bisa dinyalakan lalu dimatikan lagi.
--   3. Tetap tidak terbaca peran authenticated (deny-all kredensial dari 065).

DO $$
DECLARE
  v_user UUID := gen_random_uuid();
  v_n INT;
  v_b BOOLEAN;
  v_ditolak BOOLEAN;
BEGIN
  SELECT count(*)::INT INTO v_n FROM information_schema.columns
    WHERE table_name = 'kredensial' AND column_name = 'wajib_ganti' AND is_nullable = 'NO' AND data_type = 'boolean';
  ASSERT v_n = 1, 'kredensial.wajib_ganti (boolean NOT NULL) tidak ada';

  INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
    VALUES (v_user, 'Auth Uji 067', '7737067001', 'auth067@uji.test', true);
  INSERT INTO kredensial (user_id, password_hash)
    VALUES (v_user, 'scrypt$16384$8$1$c2FsdHNhbHRzYWx0c2FsdA==$aGFzaGhhc2hoYXNoaGFzaA==');
  SELECT wajib_ganti INTO v_b FROM kredensial WHERE user_id = v_user;
  ASSERT v_b = false, 'wajib_ganti bawaan bukan false';

  UPDATE kredensial SET wajib_ganti = true WHERE user_id = v_user;
  SELECT wajib_ganti INTO v_b FROM kredensial WHERE user_id = v_user;
  ASSERT v_b, 'wajib_ganti tidak bisa dinyalakan';
  UPDATE kredensial SET wajib_ganti = false WHERE user_id = v_user;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_ditolak := false;
  BEGIN
    SELECT count(*)::INT INTO v_n FROM kredensial WHERE wajib_ganti;
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Pengguna masuk BISA membaca kredensial.wajib_ganti';
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims', '', true);
  DELETE FROM app_user WHERE id = v_user;
END $$;
