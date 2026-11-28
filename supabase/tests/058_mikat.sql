-- Test migrasi 058 — pendataan bakat Minat dan Bakat (ADR-069).
--   1. Minat dan Bakat membaca dan menindaklanjuti; Ketua membaca saja; Admin dan departemen lain tidak membaca.
--   2. Pengguna masuk tidak bisa menambah isian langsung (hanya rute publik).
--   3. Isian individu tidak boleh berisi anggota tim; NIM wajib angka; isian ganda ditolak indeks unik.
--   4. Tidak ada trigger fn_audit di tabel bakat.

DO $$
DECLARE
  v_periode UUID;
  v_mikat UUID;
  v_int UUID;
  v_ketua UUID := gen_random_uuid();
  v_admin UUID := gen_random_uuid();
  v_anggota_mikat UUID := gen_random_uuid();
  v_kadept_int UUID := gen_random_uuid();
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
  v_bakat UUID;
BEGIN
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('Mikat uji', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_mikat FROM departemen WHERE kode = 'MIKAT';
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_admin, v_anggota_mikat, v_kadept_int] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Mikat ' || v_i, '77370580' || lpad(v_i::text, 2, '0'), 'mikat058-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_ketua, v_periode, 'KETUA', NULL), (v_admin, v_periode, 'ADMIN', NULL),
    (v_anggota_mikat, v_periode, 'ANGGOTA', v_mikat), (v_kadept_int, v_periode, 'KADEPT', v_int);

  -- Isian publik (konteks layanan = pemilik tabel).
  INSERT INTO bakat (periode_id, nama, nim, angkatan, bidang, cabang, bentuk, nama_tim, anggota)
    VALUES (v_periode, 'Pemain Uji', '9990580001', 2024, 'ESPORT', 'Mobile Legends', 'TIM', 'Tim Uji',
            '[{"nama":"Rekan Uji","nim":"9990580002"}]') RETURNING id INTO v_bakat;

  -- 1. Minat dan Bakat membaca dan menindaklanjuti.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_mikat::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE bakat SET status = 'SUDAH', dihubungi_oleh = v_anggota_mikat WHERE id = v_bakat;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  ASSERT v_n = 1, 'Anggota Minat dan Bakat gagal menindaklanjuti isian bakat';
  -- 2. Tidak bisa menambah langsung.
  v_ditolak := false;
  BEGIN
    INSERT INTO bakat (periode_id, nama, nim, angkatan, bidang) VALUES (v_periode, 'Langsung', '9990580003', 2024, 'OLAHRAGA');
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Pengguna masuk BERHASIL menambah isian bakat langsung';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ketua::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM bakat WHERE periode_id = v_periode;
  ASSERT v_n = 1, 'Ketua tidak membaca isian bakat';
  UPDATE bakat SET catatan = 'serobot' WHERE id = v_bakat;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  ASSERT v_n = 0, 'Ketua BERHASIL mengubah isian bakat (seharusnya baca saja)';
  EXECUTE 'RESET ROLE';

  FOREACH v_uid IN ARRAY ARRAY[v_admin, v_kadept_int] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM bakat;
    ASSERT v_n = 0, format('Pengguna %s di luar Minat dan Bakat membaca %s isian bakat', v_uid, v_n);
    EXECUTE 'RESET ROLE';
  END LOOP;

  -- 3. Bentuk dan NIM.
  v_ditolak := false;
  BEGIN
    INSERT INTO bakat (periode_id, nama, nim, angkatan, bidang, bentuk, anggota)
      VALUES (v_periode, 'Solo', '9990580004', 2024, 'SENI_MUSIK', 'INDIVIDU', '[{"nama":"X","nim":"1"}]');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Isian INDIVIDU dengan anggota tim DITERIMA';
  v_ditolak := false;
  BEGIN
    INSERT INTO bakat (periode_id, nama, nim, angkatan, bidang) VALUES (v_periode, 'NIM Salah', '33A7', 2024, 'OLAHRAGA');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'NIM bukan angka DITERIMA';
  v_ditolak := false;
  BEGIN
    INSERT INTO bakat (periode_id, nama, nim, angkatan, bidang, cabang, bentuk, nama_tim)
      VALUES (v_periode, 'Pemain Uji', '9990580001', 2024, 'ESPORT', 'mobile legends', 'TIM', 'Lagi');
  EXCEPTION WHEN unique_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Isian ganda (NIM, bidang, cabang sama) DITERIMA';

  -- 4. Tanpa fn_audit.
  SELECT count(*)::INT INTO v_n FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE t.tgrelid = 'bakat'::regclass AND p.proname = 'fn_audit';
  ASSERT v_n = 0, 'bakat diaudit fn_audit: nama, NIM, kontak akan terbaca Admin di audit log';

  RAISE NOTICE 'OK 058_mikat - pendataan bakat sesuai departemen';
END $$;
