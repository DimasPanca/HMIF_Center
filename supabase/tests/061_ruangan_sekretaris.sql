-- Test migrasi 061 — peminjaman ruangan hanya Sekretaris (ADR-072).
--   1. Sekretaris mencatat dan membaca peminjaman.
--   2. Kadept tidak bisa mencatat dan tidak membaca jadwal; Ketua tidak membaca jadwal.
--   3. Daftar ruangan (master data) tetap terbaca semua pengguna masuk.

DO $$
DECLARE
  v_periode UUID;
  v_int UUID;
  v_sekum UUID := gen_random_uuid();
  v_ketua UUID := gen_random_uuid();
  v_kadept UUID := gen_random_uuid();
  v_uid UUID;
  v_i INT := 0;
  v_n INT;
  v_ditolak BOOLEAN;
  v_ruangan UUID;
BEGIN
  UPDATE periode SET status = 'ARSIP' WHERE status = 'AKTIF';
  INSERT INTO periode (nama, tanggal_mulai, tanggal_selesai, status)
    VALUES ('Ruangan uji 061', '2026-09-01', '2027-08-31', 'AKTIF') RETURNING id INTO v_periode;
  SELECT id INTO v_int FROM departemen WHERE kode = 'INT';

  FOREACH v_uid IN ARRAY ARRAY[v_sekum, v_ketua, v_kadept] LOOP
    v_i := v_i + 1;
    INSERT INTO app_user (id, nama_lengkap, nim, email, is_active)
      VALUES (v_uid, 'Ruang ' || v_i, '77370610' || lpad(v_i::text, 2, '0'), 'ruang061-' || v_i || '@uji.test', true);
  END LOOP;
  INSERT INTO user_role (user_id, periode_id, role, departemen_id) VALUES
    (v_sekum, v_periode, 'SEKUM', NULL), (v_ketua, v_periode, 'KETUA', NULL), (v_kadept, v_periode, 'KADEPT', v_int);

  INSERT INTO ruangan (nama, lokasi, kapasitas) VALUES ('Aula uji 061', 'Gedung uji', 100) RETURNING id INTO v_ruangan;

  -- 1. Sekretaris.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_sekum::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO booking_ruangan (ruangan_id, periode_id, kegiatan, tanggal, waktu_mulai, waktu_selesai, dibuat_oleh)
    VALUES (v_ruangan, v_periode, 'Rapat uji 061', '2026-12-10', '09:00', '11:00', v_sekum);
  SELECT count(*)::INT INTO v_n FROM booking_ruangan WHERE ruangan_id = v_ruangan;
  ASSERT v_n = 1, 'Sekretaris tidak membaca peminjaman yang ia catat';
  EXECUTE 'RESET ROLE';

  -- 2. Kadept dan Ketua.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kadept::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  v_ditolak := false;
  BEGIN
    INSERT INTO booking_ruangan (ruangan_id, periode_id, kegiatan, tanggal, waktu_mulai, waktu_selesai, dibuat_oleh)
      VALUES (v_ruangan, v_periode, 'Serobot', '2026-12-11', '09:00', '11:00', v_kadept);
  EXCEPTION WHEN insufficient_privilege THEN v_ditolak := true;
  END;
  ASSERT v_ditolak, 'Kadept BERHASIL mencatat peminjaman ruangan';
  SELECT count(*)::INT INTO v_n FROM booking_ruangan WHERE ruangan_id = v_ruangan;
  ASSERT v_n = 0, 'Kadept membaca jadwal peminjaman ruangan';
  -- 3. Master data tetap terbaca.
  SELECT count(*)::INT INTO v_n FROM ruangan WHERE id = v_ruangan;
  ASSERT v_n = 1, 'Kadept tidak membaca daftar ruangan';
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ketua::TEXT)::TEXT, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT count(*)::INT INTO v_n FROM booking_ruangan WHERE ruangan_id = v_ruangan;
  ASSERT v_n = 0, 'Ketua membaca jadwal peminjaman ruangan';
  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'OK 061_ruangan_sekretaris - peminjaman ruangan hanya Sekretaris';
END $$;
