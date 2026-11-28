-- Test migrasi 056 — fitur Departemen Eksternal (ADR-067).
--   1. Mitra & bukti: Eksternal menulis; Ketua/Wakil membaca; departemen lain dan Admin tidak.
--   2. Bukti kampus wajib bertautan http(s) dan berstatus putusan validator.
--   3. Arsip proposal: key storage wajib berpola arsip-proposal/<uuid>.(pdf|docx), maks 15 MB.
--   4. Kunjungan bertanggal hanya untuk status DIKUNJUNGI.

DO $$
DECLARE
  v_periode UUID;
  v_eks UUID;
  v_int UUID;
  v_ketua UUID := gen_random_uuid();
  v_admin UUID := gen_random_uuid();
  v_anggota_eks UUID := gen_random_uuid();
  v_kadept_int UUID := gen_random_uuid();
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
  v_mitra UUID;
BEGIN
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('Eksternal uji', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_eks FROM departemen WHERE kode = 'EKS';
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_admin, v_anggota_eks, v_kadept_int] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Eks ' || v_i, '77370560' || lpad(v_i::text, 2, '0'), 'eks056-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_ketua, v_periode, 'KETUA', NULL), (v_admin, v_periode, 'ADMIN', NULL),
    (v_anggota_eks, v_periode, 'ANGGOTA', v_eks), (v_kadept_int, v_periode, 'KADEPT', v_int);

  -- 1. Eksternal menulis mitra dan bukti.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_eks::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO mitra_perusahaan (periode_id, nama, status, tanggal_kunjungan, dibuat_oleh)
    VALUES (v_periode, 'GDP Labs', 'DIKUNJUNGI', '2026-10-20', v_anggota_eks);
  INSERT INTO mitra_perusahaan (periode_id, nama, untuk_sponsor, dibuat_oleh)
    VALUES (v_periode, 'Telkomsigma', true, v_anggota_eks) RETURNING id INTO v_mitra;
  INSERT INTO bukti_kampus (mitra_id, jenis, kampus, tautan, status)
    VALUES (v_mitra, 'COMVIS', 'UIN Syarif Hidayatullah Jakarta', 'https://uinjkt.ac.id/berita', 'LULUS');
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ketua::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM mitra_perusahaan WHERE periode_id = v_periode;
  ASSERT v_n = 2, format('Ketua membaca %s mitra, seharusnya 2', v_n);
  SELECT count(*)::INT INTO v_n FROM bukti_kampus WHERE mitra_id = v_mitra;
  ASSERT v_n = 1, 'Ketua tidak membaca bukti kampus';
  v_ditolak := false;
  BEGIN
    INSERT INTO mitra_perusahaan (periode_id, nama) VALUES (v_periode, 'Serobot Ketua');
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Ketua BERHASIL menulis mitra (seharusnya baca saja)';
  EXECUTE 'RESET ROLE';

  FOREACH v_uid IN ARRAY ARRAY[v_admin, v_kadept_int] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM mitra_perusahaan;
    ASSERT v_n = 0, format('Pengguna %s di luar Eksternal membaca %s mitra', v_uid, v_n);
    SELECT count(*)::INT INTO v_n FROM arsip_proposal;
    ASSERT v_n = 0, 'Pengguna di luar Eksternal membaca arsip proposal';
    EXECUTE 'RESET ROLE';
  END LOOP;

  -- 2. Bukti kampus.
  v_ditolak := false;
  BEGIN
    INSERT INTO bukti_kampus (mitra_id, jenis, kampus, tautan, status) VALUES (v_mitra, 'SPONSOR', 'BINUS', 'binus.ac.id', 'LULUS');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Bukti kampus tanpa tautan http(s) DITERIMA';
  v_ditolak := false;
  BEGIN
    INSERT INTO bukti_kampus (mitra_id, jenis, kampus, tautan, status) VALUES (v_mitra, 'SPONSOR', 'BINUS', 'https://binus.ac.id', 'DITOLAK');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Bukti berstatus DITOLAK tersimpan (bukti yang ditolak validator tidak boleh masuk)';

  -- 3. Arsip proposal.
  v_ditolak := false;
  BEGIN
    INSERT INTO arsip_proposal (periode_id, jenis, judul, storage_key, mime, ukuran, nama_berkas)
      VALUES (v_periode, 'SPONSOR', 'Proposal Sponsor', '../rahasia.pdf', 'application/pdf', 100, 'a.pdf');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Key storage arsip berpola bebas DITERIMA';

  -- 4. Tanggal kunjungan.
  v_ditolak := false;
  BEGIN
    INSERT INTO mitra_perusahaan (periode_id, nama, status, tanggal_kunjungan) VALUES (v_periode, 'CDCI', 'REKOMENDASI', '2026-10-01');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Rekomendasi bertanggal kunjungan DITERIMA';

  RAISE NOTICE 'OK 056_eksternal - mitra, bukti kampus, arsip proposal sesuai departemen';
END $$;
