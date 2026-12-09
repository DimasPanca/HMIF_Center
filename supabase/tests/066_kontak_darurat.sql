-- Test migrasi 066 — kontak darurat pengurus (ADR-079).
--   1. Ketua, Wakil, Sekum membaca semua; Bendum dan anggota lain tidak.
--   2. Kadept hanya membaca departemennya; anggota hanya miliknya sendiri.
--   3. Hanya Sekum/Admin yang menulis; anggota dan Kadept tidak.
--   4. Format nomor dijaga CHECK; menghapus pengurus ikut menghapus kontaknya; tanpa fn_audit.

DO $$
DECLARE
  v_periode UUID;
  v_int UUID; v_eks UUID;
  v_ketua UUID := gen_random_uuid();
  v_wakil UUID := gen_random_uuid();
  v_sekum UUID := gen_random_uuid();
  v_bendum UUID := gen_random_uuid();
  v_kadept_int UUID := gen_random_uuid();
  v_kadept_eks UUID := gen_random_uuid();
  v_a_int UUID := gen_random_uuid();
  v_a_int2 UUID := gen_random_uuid();
  v_p_int UUID; v_p_int2 UUID; v_p_eks UUID;
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
BEGIN
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('Kontak uji 066', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';
  SELECT id INTO v_eks FROM departemen WHERE kode = 'EKS';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_wakil, v_sekum, v_bendum, v_kadept_int, v_kadept_eks, v_a_int, v_a_int2] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Kontak ' || v_i, '77370660' || lpad(v_i::text, 2, '0'), 'kontak066-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_ketua, v_periode, 'KETUA', NULL), (v_wakil, v_periode, 'WAKIL', NULL),
    (v_sekum, v_periode, 'SEKUM', NULL), (v_bendum, v_periode, 'BENDUM', NULL),
    (v_kadept_int, v_periode, 'KADEPT', v_int), (v_kadept_eks, v_periode, 'KADEPT', v_eks),
    (v_a_int, v_periode, 'ANGGOTA', v_int), (v_a_int2, v_periode, 'ANGGOTA', v_int);

  INSERT INTO pengurus (periode_id, user_id, nama_lengkap, nim, jabatan, departemen_id)
    VALUES (v_periode, v_a_int, 'Kontak 7', '7737066007', 'Anggota', v_int) RETURNING id INTO v_p_int;
  INSERT INTO pengurus (periode_id, user_id, nama_lengkap, nim, jabatan, departemen_id)
    VALUES (v_periode, v_a_int2, 'Kontak 8', '7737066008', 'Anggota', v_int) RETURNING id INTO v_p_int2;
  INSERT INTO pengurus (periode_id, user_id, nama_lengkap, nim, jabatan, departemen_id)
    VALUES (v_periode, v_kadept_eks, 'Kontak 6', '7737066006', 'Ketua Departemen', v_eks) RETURNING id INTO v_p_eks;
  INSERT INTO pengurus_kontak_darurat (pengurus_id, nomor, nama_hubungan) VALUES
    (v_p_int, '0812-3456-7890', 'Ibu Uji - Ibu'),
    (v_p_int2, '+62 813-0000-1111', 'Ayah Uji - Ayah'),
    (v_p_eks, '081300002222', 'Kakak Uji - Kakak');

  -- 1. Pimpinan membaca semua; Bendum tidak membaca apa pun.
  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_wakil, v_sekum] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM pengurus_kontak_darurat WHERE pengurus_id IN (v_p_int, v_p_int2, v_p_eks);
    EXECUTE 'RESET ROLE';
    ASSERT v_n = 3, format('Pimpinan %s hanya membaca %s kontak darurat', v_uid, v_n);
  END LOOP;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_bendum::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM pengurus_kontak_darurat;
  EXECUTE 'RESET ROLE';
  ASSERT v_n = 0, format('Bendum membaca %s kontak darurat', v_n);

  -- 2. Kadept: departemennya saja. Anggota: miliknya saja.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kadept_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM pengurus_kontak_darurat WHERE pengurus_id IN (v_p_int, v_p_int2, v_p_eks);
  EXECUTE 'RESET ROLE';
  ASSERT v_n = 2, format('Kadept Internal membaca %s kontak (harus 2, hanya Internal)', v_n);

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_a_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM pengurus_kontak_darurat;
  ASSERT v_n = 1, format('Anggota membaca %s kontak (harus 1, miliknya)', v_n);
  SELECT count(*)::INT INTO v_n FROM pengurus_kontak_darurat WHERE pengurus_id = v_p_int;
  ASSERT v_n = 1, 'Anggota tidak bisa membaca kontak daruratnya sendiri';

  -- 3. Anggota tidak bisa menulis.
  v_ditolak := false;
  BEGIN
    UPDATE pengurus_kontak_darurat SET nomor = '0800000000' WHERE pengurus_id = v_p_int;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_ditolak := v_n = 0;
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Anggota BISA mengubah kontak darurat';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kadept_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_ditolak := false;
  BEGIN
    INSERT INTO pengurus_kontak_darurat (pengurus_id, nomor, nama_hubungan) VALUES (v_p_eks, '0811111111', 'X - Y');
  EXCEPTION WHEN insufficient_privilege OR unique_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Kadept BISA menambah kontak darurat';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_sekum::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE pengurus_kontak_darurat SET nama_hubungan = 'Ibu Uji Baru - Ibu' WHERE pengurus_id = v_p_int;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  EXECUTE 'RESET ROLE';
  ASSERT v_n = 1, 'Sekum tidak bisa mengubah kontak darurat';

  -- 4. Format, kaskade, tanpa fn_audit.
  v_ditolak := false;
  BEGIN
    UPDATE pengurus_kontak_darurat SET nomor = 'telepon ibu' WHERE pengurus_id = v_p_int;
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Nomor bukan angka DITERIMA';
  v_ditolak := false;
  BEGIN
    UPDATE pengurus_kontak_darurat SET nomor_2 = 'ayah' WHERE pengurus_id = v_p_int;
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Nomor kedua bukan angka DITERIMA';
  UPDATE pengurus_kontak_darurat SET nomor_2 = '081399990000' WHERE pengurus_id = v_p_int;

  SELECT count(*)::INT INTO v_n FROM pg_trigger WHERE tgrelid = 'pengurus_kontak_darurat'::regclass AND NOT tgisinternal;
  ASSERT v_n = 0, 'pengurus_kontak_darurat punya trigger (fn_audit akan menyalin nomor telepon ke audit_log)';

  PERFORM set_config('request.jwt.claims', '', true);
  DELETE FROM pengurus WHERE id = v_p_int2;
  SELECT count(*)::INT INTO v_n FROM pengurus_kontak_darurat WHERE pengurus_id = v_p_int2;
  ASSERT v_n = 0, 'Kontak darurat tertinggal setelah pengurusnya dihapus';
END $$;
