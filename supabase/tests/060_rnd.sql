-- Test migrasi 060 — fitur Departemen RnD (ADR-071).
--   1. Penyelenggara tepercaya terisi awal, dibaca semua pengurus, ditulis RnD saja.
--   2. Mentoring: RnD memilih lomba akademik bertenggat >= H-15; tenggat < 15 hari ditolak;
--      lomba non-akademik ditolak; satu lomba per bulan (yang batal tidak dihitung).
--   3. Ide FGD: RnD menulis, Ketua membaca, Admin dan departemen lain tidak membaca.

DO $$
DECLARE
  v_periode UUID;
  v_rnd UUID;
  v_int UUID;
  v_ketua UUID := gen_random_uuid();
  v_admin UUID := gen_random_uuid();
  v_anggota_rnd UUID := gen_random_uuid();
  v_anggota_int UUID := gen_random_uuid();
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
  v_lomba_jauh UUID;
  v_lomba_dekat UUID;
  v_lomba_lain UUID;
  v_lomba_mikat UUID;
  v_mentor UUID;
  v_bulan DATE := date_trunc('month', (now() AT TIME ZONE 'Asia/Jakarta'))::date;
BEGIN
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('RnD uji', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_rnd FROM departemen WHERE kode = 'RND';
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_admin, v_anggota_rnd, v_anggota_int] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Rnd ' || v_i, '77370600' || lpad(v_i::text, 2, '0'), 'rnd060-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_ketua, v_periode, 'KETUA', NULL), (v_admin, v_periode, 'ADMIN', NULL),
    (v_anggota_rnd, v_periode, 'ANGGOTA', v_rnd), (v_anggota_int, v_periode, 'ANGGOTA', v_int);

  -- 1. Isian awal.
  SELECT count(*)::INT INTO v_n FROM penyelenggara_tepercaya WHERE nama IN ('Gemastik', 'COMPFEST', 'Arkavidia', 'Hology', 'KMIPN');
  ASSERT v_n = 5, format('Penyelenggara awal %s dari 5', v_n);

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM penyelenggara_tepercaya;
  ASSERT v_n > 0, 'Anggota Internal tidak membaca daftar penyelenggara';
  UPDATE penyelenggara_tepercaya SET catatan = 'serobot' WHERE nama = 'Gemastik';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  ASSERT v_n = 0, 'Anggota Internal BERHASIL mengubah daftar penyelenggara';
  -- Internal menambah lomba akademik (lomba dibagi Internal dan RnD).
  INSERT INTO lomba (periode_id, jenis, nama, tautan, tenggat, dibuat_oleh)
    VALUES (v_periode, 'AKADEMIK', 'Hackathon Jauh 060', 'https://example.com/a', (now() AT TIME ZONE 'Asia/Jakarta')::date + 30, v_anggota_int)
    RETURNING id INTO v_lomba_jauh;
  SELECT count(*)::INT INTO v_n FROM mentoring_lomba;
  ASSERT v_n = 0, 'Anggota Internal membaca mentoring RnD';
  EXECUTE 'RESET ROLE';

  INSERT INTO lomba (periode_id, jenis, nama, tautan, tenggat)
    VALUES (v_periode, 'AKADEMIK', 'Lomba Dekat 060', 'https://example.com/b', (now() AT TIME ZONE 'Asia/Jakarta')::date + 10)
    RETURNING id INTO v_lomba_dekat;
  INSERT INTO lomba (periode_id, jenis, nama, tautan, tenggat)
    VALUES (v_periode, 'AKADEMIK', 'Lomba Lain 060', 'https://example.com/c', (now() AT TIME ZONE 'Asia/Jakarta')::date + 40)
    RETURNING id INTO v_lomba_lain;
  INSERT INTO lomba (periode_id, jenis, nama, tautan, tenggat)
    VALUES (v_periode, 'NON_AKADEMIK', 'Futsal 060', 'https://example.com/d', (now() AT TIME ZONE 'Asia/Jakarta')::date + 40)
    RETURNING id INTO v_lomba_mikat;

  -- 2. RnD memilih.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_rnd::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_ditolak := false;
  BEGIN
    INSERT INTO mentoring_lomba (periode_id, bulan, lomba_id) VALUES (v_periode, v_bulan, v_lomba_dekat);
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Lomba bertenggat < 15 hari BISA dipilih untuk mentoring';
  v_ditolak := false;
  BEGIN
    INSERT INTO mentoring_lomba (periode_id, bulan, lomba_id) VALUES (v_periode, v_bulan, v_lomba_mikat);
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Lomba non-akademik BISA dipilih untuk mentoring';

  INSERT INTO mentoring_lomba (periode_id, bulan, lomba_id, dibuat_oleh)
    VALUES (v_periode, v_bulan, v_lomba_jauh, v_anggota_rnd) RETURNING id INTO v_mentor;
  v_ditolak := false;
  BEGIN
    INSERT INTO mentoring_lomba (periode_id, bulan, lomba_id) VALUES (v_periode, v_bulan, v_lomba_lain);
  EXCEPTION WHEN unique_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Dua lomba mentoring di bulan yang sama DITERIMA';
  UPDATE mentoring_lomba SET status = 'BATAL' WHERE id = v_mentor;
  INSERT INTO mentoring_lomba (periode_id, bulan, lomba_id) VALUES (v_periode, v_bulan, v_lomba_lain);

  INSERT INTO topik_fgd (periode_id, judul, dibuat_oleh) VALUES (v_periode, 'Etika AI generatif di kampus', v_anggota_rnd);
  v_ditolak := false;
  BEGIN
    INSERT INTO topik_fgd (periode_id, judul, status) VALUES (v_periode, 'Terlaksana tanpa tanggal', 'TERLAKSANA');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Topik FGD terlaksana tanpa tanggal DITERIMA';
  EXECUTE 'RESET ROLE';

  -- 3. Pembaca.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ketua::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM mentoring_lomba WHERE periode_id = v_periode;
  ASSERT v_n = 2, format('Ketua membaca %s mentoring, seharusnya 2', v_n);
  SELECT count(*)::INT INTO v_n FROM topik_fgd WHERE periode_id = v_periode;
  ASSERT v_n = 1, 'Ketua tidak membaca topik FGD';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM topik_fgd;
  ASSERT v_n = 0, 'Admin membaca topik FGD RnD';
  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'OK 060_rnd - penyelenggara, mentoring H-15 satu per bulan, topik FGD';
END $$;
