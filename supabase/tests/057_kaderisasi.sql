-- Test migrasi 057 — fitur Departemen Kaderisasi (ADR-068).
--   1. Data mahasiswa: Kaderisasi menulis; Ketua/Wakil membaca; Admin dan departemen lain tidak.
--   2. NIM wajib angka 8-12 digit.
--   3. Arsip kajian & bahan isu: Kaderisasi menulis di periode aktif, key storage berpola.
--   4. Form KAJIAN: organisasi (tanpa acara), boleh dibuat pengurus Kaderisasi, tidak oleh departemen lain.

DO $$
DECLARE
  v_periode UUID;
  v_kad UUID;
  v_int UUID;
  v_ketua UUID := gen_random_uuid();
  v_admin UUID := gen_random_uuid();
  v_anggota_kad UUID := gen_random_uuid();
  v_kadept_int UUID := gen_random_uuid();
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
BEGIN
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('Kaderisasi uji', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_kad FROM departemen WHERE kode = 'KAD';
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_admin, v_anggota_kad, v_kadept_int] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Kad ' || v_i, '77370570' || lpad(v_i::text, 2, '0'), 'kad057-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_ketua, v_periode, 'KETUA', NULL), (v_admin, v_periode, 'ADMIN', NULL),
    (v_anggota_kad, v_periode, 'ANGGOTA', v_kad), (v_kadept_int, v_periode, 'KADEPT', v_int);

  -- 1. Kaderisasi menulis data mahasiswa, arsip kajian, bahan isu.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_kad::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO mahasiswa (nim, nama, tahun_masuk) VALUES ('9990570001', 'Mahasiswa Uji', 2026);
  INSERT INTO arsip_kajian (periode_id, judul, topik, dibuat_oleh)
    VALUES (v_periode, 'Kajian RUU Uji', 'Pendidikan', v_anggota_kad);
  INSERT INTO bahan_isu (periode_id, judul, tautan, sumber, dibuat_oleh)
    VALUES (v_periode, 'Isu nasional uji', 'https://www.antaranews.com/berita/1', 'Antara', v_anggota_kad);
  INSERT INTO form (judul, kategori, dibuat_oleh, periode_id)
    VALUES ('Survei kajian uji', 'KAJIAN', v_anggota_kad, v_periode);
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ketua::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM mahasiswa WHERE nim = '9990570001';
  ASSERT v_n = 1, 'Ketua tidak membaca data mahasiswa';
  SELECT count(*)::INT INTO v_n FROM arsip_kajian WHERE periode_id = v_periode;
  ASSERT v_n = 1, 'Ketua tidak membaca arsip kajian';
  v_ditolak := false;
  BEGIN
    INSERT INTO mahasiswa (nim, nama, tahun_masuk) VALUES ('9990570002', 'Serobot Ketua', 2026);
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Ketua BERHASIL menulis data mahasiswa (seharusnya baca saja)';
  EXECUTE 'RESET ROLE';

  FOREACH v_uid IN ARRAY ARRAY[v_admin, v_kadept_int] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM mahasiswa;
    ASSERT v_n = 0, format('Pengguna %s di luar Kaderisasi membaca %s mahasiswa', v_uid, v_n);
    SELECT count(*)::INT INTO v_n FROM bahan_isu;
    ASSERT v_n = 0, 'Pengguna di luar Kaderisasi membaca bahan isu';
    EXECUTE 'RESET ROLE';
  END LOOP;

  -- 4. Form KAJIAN tidak boleh dibuat Kadept Internal (bukan penulis organisasi).
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kadept_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_ditolak := false;
  BEGIN
    INSERT INTO form (judul, kategori, dibuat_oleh, periode_id) VALUES ('Serobot', 'KAJIAN', v_kadept_int, v_periode);
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Kadept Internal BERHASIL membuat form KAJIAN';
  EXECUTE 'RESET ROLE';

  -- 2. NIM.
  v_ditolak := false;
  BEGIN
    INSERT INTO mahasiswa (nim, nama, tahun_masuk) VALUES ('33A7', 'NIM Salah', 2026);
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'NIM bukan angka DITERIMA';

  -- 3. Key storage arsip kajian.
  v_ditolak := false;
  BEGIN
    INSERT INTO arsip_kajian (periode_id, judul, storage_key, mime, ukuran, nama_berkas)
      VALUES (v_periode, 'Kajian', '../rahasia.pdf', 'application/pdf', 100, 'a.pdf');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Key storage arsip kajian berpola bebas DITERIMA';

  -- 4b. KAJIAN terikat acara ditolak.
  v_ditolak := false;
  BEGIN
    INSERT INTO form (judul, kategori, dibuat_oleh, periode_id, kepanitiaan_id)
      SELECT 'Kajian beracara', 'KAJIAN', v_anggota_kad, v_periode, id FROM kepanitiaan LIMIT 1;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n = 0 THEN v_ditolak := true; END IF;
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Form KAJIAN terikat acara DITERIMA';

  RAISE NOTICE 'OK 057_kaderisasi - data mahasiswa, arsip kajian, bahan isu, form KAJIAN';
END $$;
