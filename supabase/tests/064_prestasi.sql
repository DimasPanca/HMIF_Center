-- Test migrasi 064 — pendataan prestasi dan sertifikat bakat (ADR-077).
--   1. Kominfo dan Internal membaca prestasi; Ketua membaca; Admin dan departemen lain tidak.
--   2. Kominfo mengubah status desain; anggota Kaderisasi tidak bisa.
--   3. Hanya Internal yang bisa menambah (impor) dan menghapus; Kominfo tidak bisa menambah.
--   4. Key berkas berpola; isian ganda ditolak; tanpa fn_audit.
--   5. Sertifikat bakat: key/mime/ukuran harus lengkap dan berpola.

DO $$
DECLARE
  v_periode UUID;
  v_kom UUID; v_int UUID; v_kad UUID; v_mikat UUID;
  v_ketua UUID := gen_random_uuid();
  v_admin UUID := gen_random_uuid();
  v_a_kom UUID := gen_random_uuid();
  v_a_int UUID := gen_random_uuid();
  v_a_kad UUID := gen_random_uuid();
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
  v_prestasi UUID;
BEGIN
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('Prestasi uji 064', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_kom FROM departemen WHERE kode = 'KOMINFO';
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';
  SELECT id INTO v_kad FROM departemen WHERE kode = 'KAD';
  SELECT id INTO v_mikat FROM departemen WHERE kode = 'MIKAT';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_admin, v_a_kom, v_a_int, v_a_kad] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Prestasi ' || v_i, '77370640' || lpad(v_i::text, 2, '0'), 'prestasi064-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_ketua, v_periode, 'KETUA', NULL), (v_admin, v_periode, 'ADMIN', NULL),
    (v_a_kom, v_periode, 'ANGGOTA', v_kom), (v_a_int, v_periode, 'ANGGOTA', v_int), (v_a_kad, v_periode, 'ANGGOTA', v_kad);

  -- Isian publik (konteks layanan).
  INSERT INTO prestasi (periode_id, nama, nim, jurusan, tingkat, nama_prestasi, nama_kegiatan, kontak, foto_key, foto_ukuran)
    VALUES (v_periode, 'Juara Uji', '9990640001', 'Informatika', 'NASIONAL', 'Juara 1 UI/UX', 'Gemastik 2026', '0812',
            'prestasi/foto/' || gen_random_uuid() || '.jpg', 1000)
    RETURNING id INTO v_prestasi;

  -- 1. Pembaca.
  FOREACH v_uid IN ARRAY ARRAY[v_a_kom, v_a_int, v_ketua] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM prestasi WHERE id = v_prestasi;
    ASSERT v_n = 1, format('Pengguna %s tidak membaca prestasi', v_uid);
    EXECUTE 'RESET ROLE';
  END LOOP;
  FOREACH v_uid IN ARRAY ARRAY[v_admin, v_a_kad] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM prestasi;
    ASSERT v_n = 0, format('Pengguna %s di luar Kominfo/Internal membaca prestasi', v_uid);
    EXECUTE 'RESET ROLE';
  END LOOP;

  -- 2. Status desain.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_a_kom::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE prestasi SET status_desain = 'DIKERJAKAN', desain_oleh = v_a_kom WHERE id = v_prestasi;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  ASSERT v_n = 1, 'Kominfo gagal mengubah status desain';
  -- 3. Kominfo tidak menambah.
  v_ditolak := false;
  BEGIN
    INSERT INTO prestasi (periode_id, nama, nim, tingkat, nama_prestasi, nama_kegiatan)
      VALUES (v_periode, 'Serobot', '9990640002', 'NASIONAL', 'Juara', 'Lomba');
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Kominfo BERHASIL menambah prestasi langsung';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_a_kad::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE prestasi SET status_desain = 'SELESAI' WHERE id = v_prestasi;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  ASSERT v_n = 0, 'Anggota Kaderisasi BERHASIL mengubah prestasi';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_a_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO prestasi (periode_id, nama, nim, tingkat, nama_prestasi, nama_kegiatan, asal)
    VALUES (v_periode, 'Impor Uji', '9990640003', 'UNIVERSITAS', 'Juara 2 Debat', 'Debat Fakultas', 'IMPOR');
  DELETE FROM prestasi WHERE nim = '9990640003' AND periode_id = v_periode;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  ASSERT v_n = 1, 'Internal gagal menghapus prestasi';
  EXECUTE 'RESET ROLE';

  -- 4. Pola key, isian ganda, tanpa audit.
  v_ditolak := false;
  BEGIN
    INSERT INTO prestasi (periode_id, nama, nim, tingkat, nama_prestasi, nama_kegiatan, foto_key)
      VALUES (v_periode, 'Jahat', '9990640004', 'NASIONAL', 'X', 'Y', 'aset/x.jpg');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Key foto berpola bebas DITERIMA';
  v_ditolak := false;
  BEGIN
    INSERT INTO prestasi (periode_id, nama, nim, tingkat, nama_prestasi, nama_kegiatan)
      VALUES (v_periode, 'Juara Uji', '9990640001', 'NASIONAL', 'juara 1 ui/ux', 'GEMASTIK 2026');
  EXCEPTION WHEN unique_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Prestasi ganda DITERIMA';
  SELECT count(*)::INT INTO v_n FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE t.tgrelid = 'prestasi'::regclass AND p.proname = 'fn_audit';
  ASSERT v_n = 0, 'prestasi diaudit fn_audit: NIM dan nomor WA akan terbaca Admin di audit log';

  -- 5. Sertifikat bakat.
  v_ditolak := false;
  BEGIN
    INSERT INTO bakat (periode_id, nama, nim, angkatan, bidang, sertifikat_key)
      VALUES (v_periode, 'Sertifikat Setengah', '9990640005', 2024, 'OLAHRAGA', 'bakat/sertifikat/' || gen_random_uuid() || '.jpg');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Sertifikat bakat tanpa MIME dan ukuran DITERIMA';
  INSERT INTO bakat (periode_id, nama, nim, angkatan, bidang, sertifikat_key, sertifikat_mime, sertifikat_ukuran)
    VALUES (v_periode, 'Sertifikat Lengkap', '9990640006', 2024, 'OLAHRAGA',
            'bakat/sertifikat/' || gen_random_uuid() || '.pdf', 'application/pdf', 500000);

  RAISE NOTICE 'OK 064_prestasi - prestasi Kominfo/Internal, sertifikat bakat';
END $$;
