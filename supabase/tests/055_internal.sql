-- Test migrasi 055 — fitur Departemen Internal (ADR-066).
--   1. Aspirasi hanya terbaca Kadept Internal dan Ketua: Admin, BPH, Wakil, Sekum, Kadept lain,
--      dan Anggota Internal TIDAK. Tidak ada jalan INSERT lewat role authenticated.
--   2. Aspirasi tidak meninggalkan isi di audit_log (tanpa trigger fn_audit).
--   3. Evaluasi rapat: anggota Internal menulis, Ketua/Wakil membaca, departemen lain tidak.
--   4. Lomba: semua pengurus membaca; AKADEMIK ditulis Internal/RnD, NON_AKADEMIK oleh Minat dan Bakat.
--   5. Wisudawan: hanya Internal yang menulis; gelombang harus berformat YYYY-N.

DO $$
DECLARE
  v_periode UUID;
  v_int UUID;
  v_eks UUID;
  v_mikat UUID;
  v_ketua UUID := gen_random_uuid();
  v_wakil UUID := gen_random_uuid();
  v_sekum UUID := gen_random_uuid();
  v_admin UUID := gen_random_uuid();
  v_bph UUID := gen_random_uuid();
  v_kadept_int UUID := gen_random_uuid();
  v_anggota_int UUID := gen_random_uuid();
  v_kadept_eks UUID := gen_random_uuid();
  v_anggota_mikat UUID := gen_random_uuid();
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
  v_aspirasi UUID;
  v_sandi TEXT := 'v1.aXY.dGFn.ZGF0YQ';
BEGIN
  -- Hanya satu periode boleh AKTIF; yang lama diarsipkan sementara (transaksi ini di-ROLLBACK).
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('Internal uji', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';
  SELECT id INTO v_eks FROM departemen WHERE kode = 'EKS';
  SELECT id INTO v_mikat FROM departemen WHERE kode = 'MIKAT';
  ASSERT v_int IS NOT NULL AND v_eks IS NOT NULL AND v_mikat IS NOT NULL, 'Departemen INT/EKS/MIKAT belum tersemai';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_wakil, v_sekum, v_admin, v_bph, v_kadept_int, v_anggota_int, v_kadept_eks, v_anggota_mikat] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Int ' || v_i, '77370550' || lpad(v_i::text, 2, '0'), 'int055-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_ketua, v_periode, 'KETUA', NULL), (v_wakil, v_periode, 'WAKIL', NULL),
    (v_sekum, v_periode, 'SEKUM', NULL), (v_admin, v_periode, 'ADMIN', NULL),
    (v_bph, v_periode, 'BPH', v_int),
    (v_kadept_int, v_periode, 'KADEPT', v_int), (v_anggota_int, v_periode, 'ANGGOTA', v_int),
    (v_kadept_eks, v_periode, 'KADEPT', v_eks), (v_anggota_mikat, v_periode, 'ANGGOTA', v_mikat);

  INSERT INTO aspirasi (periode_id, isi_sandi, kategori) VALUES (v_periode, v_sandi, 'FASILITAS') RETURNING id INTO v_aspirasi;

  ---------------------------------------------------------------------------
  -- 1. Aspirasi: siapa membaca
  ---------------------------------------------------------------------------
  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_kadept_int] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM aspirasi WHERE id = v_aspirasi;
    ASSERT v_n = 1, format('Pembaca sah (%s) tidak melihat aspirasi', v_uid);
    EXECUTE 'RESET ROLE';
  END LOOP;

  FOREACH v_uid IN ARRAY ARRAY[v_admin, v_bph, v_wakil, v_sekum, v_anggota_int, v_kadept_eks] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM aspirasi;
    ASSERT v_n = 0, format('Pengguna %s yang tidak berhak melihat %s aspirasi', v_uid, v_n);
    EXECUTE 'RESET ROLE';
  END LOOP;

  -- Ketua sekalipun tidak bisa menyisipkan aspirasi lewat klien (hanya server, lewat form publik).
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ketua::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_ditolak := false;
  BEGIN
    INSERT INTO aspirasi (periode_id, isi_sandi) VALUES (v_periode, v_sandi);
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'authenticated BERHASIL menyisipkan aspirasi langsung';
  EXECUTE 'RESET ROLE';

  -- Isi wajib berbentuk sandi, bukan teks polos.
  v_ditolak := false;
  BEGIN
    INSERT INTO aspirasi (periode_id, isi_sandi) VALUES (v_periode, 'teks polos aspirasi');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Aspirasi teks polos DITERIMA; isi harus tersandi';

  ---------------------------------------------------------------------------
  -- 2. Tanpa jejak isi di audit_log
  ---------------------------------------------------------------------------
  SELECT count(*)::INT INTO v_n FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE t.tgrelid = 'aspirasi'::regclass AND p.proname = 'fn_audit';
  ASSERT v_n = 0, 'aspirasi diaudit fn_audit: isinya akan terbaca Admin di audit log';
  -- Hanya baris dari transaksi tes ini (created_at = now()); DB uji boleh berisi jejak status yang sah.
  SELECT count(*)::INT INTO v_n FROM audit_log WHERE entitas = 'aspirasi' AND created_at >= now();
  ASSERT v_n = 0, format('%s baris audit aspirasi tercatat dari INSERT', v_n);

  ---------------------------------------------------------------------------
  -- 3. Evaluasi rapat
  ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO evaluasi_rapat (periode_id, departemen_id, tempat, tanggal, poin, dibuat_oleh)
    VALUES (v_periode, v_eks, 'Sekretariat HMIF', '2026-11-10', 'Rapat molor 30 menit', v_anggota_int);
  EXECUTE 'RESET ROLE';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_wakil, v_kadept_int] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::TEXT)::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT count(*)::INT INTO v_n FROM evaluasi_rapat WHERE periode_id = v_periode;
    ASSERT v_n = 1, format('Pembaca sah %s melihat %s evaluasi', v_uid, v_n);
    EXECUTE 'RESET ROLE';
  END LOOP;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kadept_eks::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM evaluasi_rapat;
  ASSERT v_n = 0, 'Kadept departemen lain membaca evaluasi rapat Internal';
  v_ditolak := false;
  BEGIN
    INSERT INTO evaluasi_rapat (periode_id, departemen_id, tempat, tanggal, poin, dibuat_oleh)
      VALUES (v_periode, v_int, 'X', '2026-11-10', 'Serobot', v_kadept_eks);
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Kadept departemen lain BERHASIL menulis evaluasi rapat';
  EXECUTE 'RESET ROLE';

  ---------------------------------------------------------------------------
  -- 4. Lomba
  ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO lomba (periode_id, jenis, nama, tautan, tenggat, dibuat_oleh)
    VALUES (v_periode, 'AKADEMIK', 'Data Slayer 4.0', 'https://data-slayer.com/', '2026-12-08', v_anggota_int);
  v_ditolak := false;
  BEGIN
    INSERT INTO lomba (periode_id, jenis, nama, tautan, dibuat_oleh)
      VALUES (v_periode, 'NON_AKADEMIK', 'Futsal Banten Cup', 'https://contoh.id/futsal', v_anggota_int);
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Internal BERHASIL menulis lomba non-akademik (milik Minat dan Bakat)';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_mikat::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO lomba (periode_id, jenis, nama, tautan, dibuat_oleh)
    VALUES (v_periode, 'NON_AKADEMIK', 'Futsal Banten Cup', 'https://contoh.id/futsal', v_anggota_mikat);
  SELECT count(*)::INT INTO v_n FROM lomba WHERE periode_id = v_periode;
  ASSERT v_n = 2, format('Anggota Mikat membaca %s lomba, seharusnya 2 (semua pengurus membaca)', v_n);
  EXECUTE 'RESET ROLE';

  v_ditolak := false;
  BEGIN
    INSERT INTO lomba (periode_id, jenis, nama, tautan) VALUES (v_periode, 'AKADEMIK', 'Tanpa tautan sah', 'data-slayer.com');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Lomba dengan tautan bukan http(s) DITERIMA';

  ---------------------------------------------------------------------------
  -- 5. Wisudawan
  ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kadept_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO wisudawan (periode_id, gelombang, nama, angkatan) VALUES (v_periode, '2026-7', 'SIDQI NAJIHAH', 2022);
  v_ditolak := false;
  BEGIN
    INSERT INTO wisudawan (periode_id, gelombang, nama) VALUES (v_periode, '2026-7', 'sidqi najihah');
  EXCEPTION WHEN unique_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Wisudawan yang sama tercatat dua kali di gelombang yang sama';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM wisudawan;
  ASSERT v_n = 0, 'Admin membaca daftar wisudawan Internal';
  EXECUTE 'RESET ROLE';

  v_ditolak := false;
  BEGIN
    INSERT INTO wisudawan (periode_id, gelombang, nama) VALUES (v_periode, 'Gelombang VII', 'Budi');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Gelombang berformat bebas DITERIMA';

  RAISE NOTICE 'OK 055_internal - aspirasi hanya Kadept INT & Ketua, tanpa jejak isi; evaluasi, lomba, wisudawan sesuai departemen';
END $$;
