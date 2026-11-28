-- Test migrasi 059 — fitur Departemen Kominfo (ADR-070).
--   1. Kalender: isian awal ada (hari tetap + SKB 2027); semua pengurus membaca; hanya Kominfo menulis.
--   2. Ide konten: Kominfo menulis; Ketua membaca; departemen lain dan Admin tidak membaca;
--      status DIJADWALKAN wajib bertanggal.
--   3. Aset: semua pengurus membaca; hanya Kominfo menulis; key storage berpola; tanpa berkas wajib palet.

DO $$
DECLARE
  v_periode UUID;
  v_kom UUID;
  v_int UUID;
  v_ketua UUID := gen_random_uuid();
  v_admin UUID := gen_random_uuid();
  v_anggota_kom UUID := gen_random_uuid();
  v_anggota_int UUID := gen_random_uuid();
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
BEGIN
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('Kominfo uji', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_kom FROM departemen WHERE kode = 'KOMINFO';
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';

  FOREACH v_uid IN ARRAY ARRAY[v_ketua, v_admin, v_anggota_kom, v_anggota_int] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Kom ' || v_i, '77370590' || lpad(v_i::text, 2, '0'), 'kom059-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_ketua, v_periode, 'KETUA', NULL), (v_admin, v_periode, 'ADMIN', NULL),
    (v_anggota_kom, v_periode, 'ANGGOTA', v_kom), (v_anggota_int, v_periode, 'ANGGOTA', v_int);

  -- 1. Isian awal kalender.
  SELECT count(*)::INT INTO v_n FROM hari_penting WHERE sumber = 'SKB 3 Menteri 2027';
  ASSERT v_n = 21, format('Isian SKB 2027 berjumlah %s, seharusnya 21 (13 libur berpindah + 8 cuti bersama)', v_n);
  SELECT count(*)::INT INTO v_n FROM hari_penting WHERE berulang AND jenis = 'TEKNOLOGI';
  ASSERT v_n >= 10, 'Hari teknologi berulang belum terisi';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_int::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM hari_penting;
  ASSERT v_n > 0, 'Anggota Internal tidak membaca kalender hari penting';
  UPDATE hari_penting SET catatan = 'serobot' WHERE nama = 'Hari Pahlawan';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  ASSERT v_n = 0, 'Anggota Internal BERHASIL mengubah kalender';
  SELECT count(*)::INT INTO v_n FROM ide_konten;
  ASSERT v_n = 0, 'Anggota Internal membaca ide konten Kominfo';
  v_ditolak := false;
  BEGIN
    INSERT INTO aset (nama, kategori, warna) VALUES ('Serobot', 'PALET', '[{"nama":"X","hex":"#000000"}]');
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Anggota Internal BERHASIL menambah aset';
  EXECUTE 'RESET ROLE';

  -- 2 & 3. Kominfo menulis.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anggota_kom::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO hari_penting (tanggal, nama, jenis, dibuat_oleh) VALUES ('2027-02-09', 'Safer Internet Day 2027 uji', 'TEKNOLOGI', v_anggota_kom);
  INSERT INTO ide_konten (periode_id, judul, status, tanggal_rencana, dibuat_oleh)
    VALUES (v_periode, 'Tips aman dari kebocoran data', 'DIJADWALKAN', '2027-01-28', v_anggota_kom);
  INSERT INTO aset (nama, kategori, warna, dibuat_oleh)
    VALUES ('Palet tes 059', 'PALET', '[{"nama":"Navy","hex":"#22408F"}]', v_anggota_kom);
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ketua::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM ide_konten WHERE periode_id = v_periode;
  ASSERT v_n = 1, 'Ketua tidak membaca ide konten';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM ide_konten;
  ASSERT v_n = 0, 'Admin membaca ide konten Kominfo';
  SELECT count(*)::INT INTO v_n FROM aset WHERE nama = 'Palet tes 059';
  ASSERT v_n = 1, 'Admin tidak membaca aset (semua pengurus boleh mengunduh)';
  EXECUTE 'RESET ROLE';

  v_ditolak := false;
  BEGIN
    INSERT INTO ide_konten (periode_id, judul, status) VALUES (v_periode, 'Tanpa tanggal', 'DIJADWALKAN');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Ide konten DIJADWALKAN tanpa tanggal DITERIMA';
  v_ditolak := false;
  BEGIN
    INSERT INTO aset (nama, kategori) VALUES ('Kosong', 'LOGO');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Aset tanpa berkas dan tanpa warna DITERIMA';
  v_ditolak := false;
  BEGIN
    INSERT INTO aset (nama, kategori, storage_key, mime, ukuran, nama_berkas)
      VALUES ('Jahat', 'LOGO', 'aset/x.svg', 'image/svg+xml', 10, 'x.svg');
  EXCEPTION WHEN check_violation THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Key storage aset berpola bebas DITERIMA';

  RAISE NOTICE 'OK 059_kominfo - kalender, ide konten, aset sesuai departemen';
END $$;
