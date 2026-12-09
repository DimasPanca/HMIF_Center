/**
 * Sesi dan alur login.
 *
 * Seluruh keputusan login ada di sini, dan route handler di `app/api/auth/`
 * hanya menerjemahkan hasilnya menjadi respons HTTP. Pembagian itu disengaja:
 * urutan pemeriksaan pada alur login menentukan apa yang bocor kepada
 * penyerang, dan aturan seperti itu tidak boleh tersebar di beberapa berkas
 * yang dimiliki lane berbeda.
 *
 * ===========================================================================
 * URUTAN PEMERIKSAAN — DAN KENAPA URUTANNYA BEGITU
 * ===========================================================================
 * Mengikuti USER_FLOW §2.3, dan setiap langkah ada alasannya:
 *
 *   1. BATAS PERCOBAAN, sebelum password diperiksa sama sekali.
 *      Kalau password diperiksa lebih dulu, penyerang dapat mengukur selisih
 *      waktu antara "email tidak ada" dan "password salah", lalu menyusun
 *      daftar email yang terdaftar tanpa pernah berhasil masuk.
 *
 *   2. KREDENSIAL, dari tabel `kredensial` (ADR-078: scrypt; hash bcrypt lama
 *      salinan Supabase Auth tetap berlaku dan diganti scrypt saat berhasil).
 *
 *   3. is_active, setelah password benar.
 *      Diperiksa belakangan supaya pesan "akun dinonaktifkan" hanya sampai
 *      kepada orang yang memang tahu passwordnya. Menampilkannya lebih awal
 *      berarti memberi tahu penyerang bahwa email itu terdaftar.
 *
 *   4. PERIODE AKTIF.
 *      USER_FLOW §2.3 menyebutnya sebagai keadaan tersendiri, dan kontrak
 *      T-045 tidak. Tanpa periode aktif, `auth_roles()` mengembalikan array
 *      kosong dan pengguna masuk ke aplikasi yang seluruh datanya tampak
 *      hilang — tanpa satu pun pesan yang menjelaskan kenapa.
 *
 * ===========================================================================
 * SATU PESAN UNTUK DUA KEGAGALAN YANG BERBEDA
 * ===========================================================================
 * Email tidak terdaftar dan password salah menghasilkan `KREDENSIAL_SALAH`
 * dengan kalimat yang sama persis (PRD F-1.1). Membedakannya adalah cara
 * termurah bagi siapa pun untuk menyusun daftar seluruh pengurus HMIF:
 * coba satu email, lihat pesannya.
 *
 * Sumber: PRD F-1.1 · USER_FLOW §2.3 · SYSTEM_DESIGN §18.3 · INV-02
 */

import { cookies } from 'next/headers';

import { db } from '@/lib/db/client';
import {
  BATAS_PERCOBAAN,
  ENTITAS_AUTH,
  kalimatTunggu,
  normalkanEmail,
  periksaBatas,
} from './rate-limit';
import { hashSandi, verifikasiPalsu, verifikasiSandi } from './sandi';
import { kataSandi } from './skema-pengguna';
import {
  buatTokenSesi,
  hashTokenSesi,
  NAMA_COOKIE_SESI,
  opsiCookieSesi,
  tokenSesiWajar,
  UMUR_SESI_DETIK,
} from './sesi-token';

if (typeof window !== 'undefined') {
  throw new Error('lib/auth/session.ts adalah modul server-only.');
}

// ---------------------------------------------------------------------------
// BENTUK DATA — inilah kontrak dengan route handler milik lane ui
// ---------------------------------------------------------------------------

export type KodeGagalLogin =
  /** Email tidak terdaftar ATAU password salah. Sengaja tidak dibedakan. */
  | 'KREDENSIAL_SALAH'
  /** Terlalu banyak percobaan gagal. `sisaDetik` terisi. */
  | 'TERLALU_BANYAK_PERCOBAAN'
  /** Password benar, tetapi `app_user.is_active = false`. */
  | 'AKUN_NONAKTIF'
  /** Tidak ada periode berstatus AKTIF. */
  | 'TIDAK_ADA_PERIODE'
  /** Masukan tidak lengkap. */
  | 'INPUT_TIDAK_VALID';

export interface HasilLoginSukses {
  ok: true;
  userId: string;
  namaLengkap: string;
  /** Tujuan setelah login. Route handler mengalihkan ke sini. */
  redirect: string;
}

export interface HasilLoginGagal {
  ok: false;
  kode: KodeGagalLogin;
  /** Kalimat siap tampil, sudah dalam bahasa Indonesia. */
  pesan: string;
  /** Hanya terisi pada `TERLALU_BANYAK_PERCOBAAN`. */
  sisaDetik?: number;
}

export type HasilLogin = HasilLoginSukses | HasilLoginGagal;

export interface ParamLogin {
  email: string;
  password: string;
  /** Dari header `x-forwarded-for` elemen pertama, atau `x-real-ip`. */
  ip: string | null;
  userAgent: string | null;
  /** Isi `?next=` bila ada. Divalidasi di sini, bukan dipercaya. */
  next?: string | null;
}

export interface Sesi {
  userId: string;
  email: string;
  namaLengkap: string;
  isActive: boolean;
  /** Password terakhir disetel Admin (ADR-081): pengguna wajib menggantinya sebelum memakai dasbor. */
  wajibGantiSandi?: boolean;
}

// ---------------------------------------------------------------------------
// SESI (ADR-078: tabel sesi_login + cookie httpOnly, menggantikan Supabase Auth)
// ---------------------------------------------------------------------------

const produksi = () => process.env.NODE_ENV === 'production';

/**
 * Sesi yang sedang berjalan, atau `null`.
 *
 * Token di cookie diverifikasi ke database setiap kali (hash cocok, belum kedaluwarsa) — bukan sekadar
 * dibaca isinya. Cookie yang dipalsukan atau sesi yang sudah keluar langsung ditolak.
 */
export async function sesiSaatIni(): Promise<Sesi | null> {
  const token = (await cookies()).get(NAMA_COOKIE_SESI)?.value;
  if (!tokenSesiWajar(token)) return null;
  const baris = await db.$queryRaw<{ user_id: string; email: string; nama_lengkap: string; is_active: boolean; wajib_ganti: boolean }[]>`
    SELECT u.id::text AS user_id, u.email, u.nama_lengkap, u.is_active, COALESCE(k.wajib_ganti, false) AS wajib_ganti
    FROM sesi_login s JOIN app_user u ON u.id = s.user_id LEFT JOIN kredensial k ON k.user_id = u.id
    WHERE s.token_hash = ${await hashTokenSesi(token)} AND s.kedaluwarsa_at > now()
  `;
  const u = baris[0];
  if (!u) return null;
  return { userId: u.user_id, email: u.email, namaLengkap: u.nama_lengkap, isActive: u.is_active, wajibGantiSandi: u.wajib_ganti };
}

/** Membuat sesi baru dan memasang cookie-nya (hanya di Route Handler / Server Action). */
async function mulaiSesi(userId: string, ip: string | null, userAgent: string | null): Promise<void> {
  const token = buatTokenSesi();
  await db.$executeRaw`
    INSERT INTO sesi_login (token_hash, user_id, kedaluwarsa_at, ip_address, user_agent)
    VALUES (${await hashTokenSesi(token)}, ${userId}::uuid, now() + make_interval(secs => ${UMUR_SESI_DETIK}::int),
            ${ip}::inet, ${userAgent ? userAgent.slice(0, 500) : null})
  `;
  (await cookies()).set(NAMA_COOKIE_SESI, token, opsiCookieSesi(produksi()));
}

/** Menyetel password (aktivasi undangan, skrip atur password). Semua sesi lama ikut berakhir. */
export async function setelSandi(userId: string, sandi: string): Promise<void> {
  const hash = await hashSandi(sandi);
  await db.$executeRaw`
    INSERT INTO kredensial (user_id, password_hash, wajib_ganti) VALUES (${userId}::uuid, ${hash}, false)
    ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, wajib_ganti = false, diubah_at = now()
  `;
  await db.$executeRaw`DELETE FROM sesi_login WHERE user_id = ${userId}::uuid`;
}

// ---------------------------------------------------------------------------
// GANTI PASSWORD (ADR-079) — pemilik akun, dengan password lama
// ---------------------------------------------------------------------------

export type KodeGagalGantiSandi = 'INPUT_TIDAK_VALID' | 'SANDI_LAMA_SALAH' | 'TERLALU_BANYAK_PERCOBAAN';
export type HasilGantiSandi = { ok: true } | { ok: false; kode: KodeGagalGantiSandi; pesan: string; sisaDetik?: number };

/**
 * Mengganti password akun yang sedang masuk. Password lama wajib benar; salah tebak dihitung pembatas
 * percobaan yang sama dengan login (kunci = email akun), supaya sesi yang tertinggal di komputer
 * bersama tidak bisa dipakai menebak password lalu mengambil alih akun. Semua sesi lain berakhir;
 * sesi perangkat ini diganti sesi baru.
 */
export async function gantiSandi(p: {
  sesi: Sesi;
  sandiLama: string;
  sandiBaru: string;
  ip: string | null;
  userAgent: string | null;
}): Promise<HasilGantiSandi> {
  const cek = kataSandi.safeParse(p.sandiBaru);
  if (!cek.success) return { ok: false, kode: 'INPUT_TIDAK_VALID', pesan: cek.error.issues[0]?.message ?? 'Password baru tidak valid.' };
  if (p.sandiBaru.length > 128) return { ok: false, kode: 'INPUT_TIDAK_VALID', pesan: 'Password maksimal 128 karakter.' };
  if (p.sandiBaru === p.sandiLama) return { ok: false, kode: 'INPUT_TIDAK_VALID', pesan: 'Password baru harus berbeda dari password lama.' };

  const email = normalkanEmail(p.sesi.email);
  const batas = await periksaBatas(email, p.ip);
  if (batas.terkunci) {
    return {
      ok: false,
      kode: 'TERLALU_BANYAK_PERCOBAAN',
      pesan: `Terlalu banyak percobaan gagal. Coba lagi dalam ${kalimatTunggu(batas.sisaDetik)}.`,
      sisaDetik: batas.sisaDetik,
    };
  }
  const baris = await db.$queryRaw<{ password_hash: string }[]>`
    SELECT password_hash FROM kredensial WHERE user_id = ${p.sesi.userId}::uuid
  `;
  const hash = baris[0]?.password_hash;
  const v = hash ? await verifikasiSandi(p.sandiLama, hash) : null;
  if (!v?.cocok) {
    if (!hash) await verifikasiPalsu(p.sandiLama);
    await catatAudit({ aksi: 'LOGIN_GAGAL', email, userId: p.sesi.userId, ip: p.ip, userAgent: p.userAgent, keterangan: 'password lama salah saat ganti password' });
    return { ok: false, kode: 'SANDI_LAMA_SALAH', pesan: 'Password lama salah.' };
  }

  await setelSandi(p.sesi.userId, p.sandiBaru);
  await mulaiSesi(p.sesi.userId, p.ip, p.userAgent);
  await catatAudit({ aksi: 'GANTI_PASSWORD', email, userId: p.sesi.userId, ip: p.ip, userAgent: p.userAgent });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// LOGIN
// ---------------------------------------------------------------------------

const PESAN_KREDENSIAL = 'NIM/email atau password salah';

/** NIM dipakai sebagai nama pengguna (ADR-079); selain pola ini, isian dianggap email. */
const POLA_NIM_LOGIN = /^\d{6,20}$/;

export async function login(p: ParamLogin): Promise<HasilLogin> {
  // `email` berisi NIM ATAU email. Keduanya dinormalkan sama (trim + huruf kecil), dan kunci pembatas
  // percobaan memakai nilai yang diketik, jadi menebak lewat NIM dan lewat email dibatasi terpisah.
  const email = normalkanEmail(p.email);
  const password = p.password ?? '';

  if (!email || !password) {
    return { ok: false, kode: 'INPUT_TIDAK_VALID', pesan: 'NIM/email dan password wajib diisi.' };
  }

  // --- 1. Batas percobaan, sebelum password disentuh -----------------------
  const batas = await periksaBatas(email, p.ip);
  if (batas.terkunci) {
    // Percobaan yang ditolak batas TIDAK dicatat sebagai kegagalan baru.
    // Kalau dicatat, penyerang yang terus menekan tombol akan memperpanjang
    // kuncinya sendiri tanpa batas — dan begitu pula pengguna sah yang
    // panik mencoba berulang kali.
    return {
      ok: false,
      kode: 'TERLALU_BANYAK_PERCOBAAN',
      pesan: `Terlalu banyak percobaan gagal. Coba lagi dalam ${kalimatTunggu(batas.sisaDetik)}.`,
      sisaDetik: batas.sisaDetik,
    };
  }

  // --- 2. Kredensial -------------------------------------------------------
  // Email tidak terdaftar dan akun tanpa password (undangan belum diaktifkan) tetap menjalankan
  // verifikasi palsu, supaya lama prosesnya sama dengan "password salah" (PRD F-1.1).
  type BarisAkun = { id: string; nama_lengkap: string; is_active: boolean; password_hash: string | null };
  const akun = POLA_NIM_LOGIN.test(email)
    ? // NIM tidak dijamin unik di app_user (akun nonaktif lama, akun teknis). Akun aktif didahulukan;
      // bila tetap lebih dari satu kandidat, login ditolak alih-alih menebak akun mana yang dimaksud.
      await db.$queryRaw<BarisAkun[]>`
        SELECT u.id::text, u.nama_lengkap, u.is_active, k.password_hash
        FROM app_user u LEFT JOIN kredensial k ON k.user_id = u.id
        WHERE u.nim = ${email}
        ORDER BY u.is_active DESC
        LIMIT 2
      `.then((r) => (r.length === 2 && r[0]?.is_active === r[1]?.is_active ? [] : r.slice(0, 1)))
    : await db.$queryRaw<BarisAkun[]>`
        SELECT u.id::text, u.nama_lengkap, u.is_active, k.password_hash
        FROM app_user u LEFT JOIN kredensial k ON k.user_id = u.id
        WHERE lower(u.email) = ${email}
        LIMIT 1
      `;
  const u = akun[0];
  const v = u?.password_hash ? await verifikasiSandi(password, u.password_hash) : null;
  if (!u || !v?.cocok) {
    if (!u?.password_hash) await verifikasiPalsu(password);
    await catatAudit({
      aksi: 'LOGIN_GAGAL',
      email,
      userId: null,
      ip: p.ip,
      userAgent: p.userAgent,
      keterangan: 'kredensial salah',
    });
    return { ok: false, kode: 'KREDENSIAL_SALAH', pesan: PESAN_KREDENSIAL };
  }
  const userId = u.id;
  // Hash lama (bcrypt salinan Supabase Auth) diganti scrypt sekarang, saat password asli tersedia.
  if (v.perluDiperbarui) {
    await db.$executeRaw`
      UPDATE kredensial SET password_hash = ${await hashSandi(password)}, diubah_at = now() WHERE user_id = ${userId}::uuid
    `.catch(() => undefined);
  }

  // --- 3. Akun aktif -------------------------------------------------------
  if (!u.is_active) {
    await catatAudit({
      aksi: 'LOGIN_GAGAL',
      email,
      userId,
      ip: p.ip,
      userAgent: p.userAgent,
      keterangan: 'akun nonaktif',
    });
    return {
      ok: false,
      kode: 'AKUN_NONAKTIF',
      pesan: 'Akun ini dinonaktifkan. Hubungi Admin.',
    };
  }

  // --- 4. Periode aktif ----------------------------------------------------
  const periode = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM periode WHERE status = 'AKTIF' LIMIT 1
  `;
  if (!periode[0]) {
    await catatAudit({
      aksi: 'LOGIN_GAGAL',
      email,
      userId,
      ip: p.ip,
      userAgent: p.userAgent,
      keterangan: 'tidak ada periode aktif',
    });
    return {
      ok: false,
      kode: 'TIDAK_ADA_PERIODE',
      pesan: 'Belum ada periode kepengurusan yang aktif. Hubungi Admin.',
    };
  }

  // --- 5. Sukses -----------------------------------------------------------
  // Sesi baru dibuat SETELAH semua pemeriksaan lolos: kegagalan di atas tidak pernah meninggalkan cookie.
  await mulaiSesi(userId, p.ip, p.userAgent);
  await catatAudit({
    aksi: 'LOGIN',
    email,
    userId,
    ip: p.ip,
    userAgent: p.userAgent,
    periodeId: periode[0].id,
  });

  return {
    ok: true,
    userId,
    namaLengkap: u.nama_lengkap,
    redirect: tujuanAman(p.next),
  };
}

export async function logout(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(NAMA_COOKIE_SESI)?.value;
  if (tokenSesiWajar(token)) {
    await db.$executeRaw`DELETE FROM sesi_login WHERE token_hash = ${await hashTokenSesi(token)}`;
  }
  jar.set(NAMA_COOKIE_SESI, '', { ...opsiCookieSesi(produksi()), maxAge: 0 });
}

// ---------------------------------------------------------------------------
// PEMBANTU
// ---------------------------------------------------------------------------

/**
 * Membersihkan `?next=` sebelum dipakai mengalihkan.
 *
 * Nilai ini datang dari URL, jadi datang dari siapa saja. Tanpa pembersihan,
 * tautan `/login?next=https://situs-palsu.example` mengubah halaman login
 * yang sah menjadi batu loncatan phishing: korban melihat domain HMIF yang
 * benar, memasukkan password, lalu dilempar ke tempat lain.
 *
 * Hanya path relatif satu garis miring yang diterima. `//jahat.example`
 * ditolak karena peramban membacanya sebagai URL protokol-relatif.
 */
export function tujuanAman(next: string | null | undefined): string {
  const BERANDA = '/';
  if (!next) return BERANDA;

  const n = next.trim();
  if (!n.startsWith('/')) return BERANDA;
  if (n.startsWith('//') || n.startsWith('/\\')) return BERANDA;

  // Syarat di atas sudah menanggung sebagian besar beban: apa pun yang tidak
  // diawali satu garis miring — termasuk "https://jahat.example" dan
  // "javascript:alert(1)" — berhenti di sana. Sempat ada pemeriksaan
  // includes('://') di baris ini sebagai penjaga tambahan, lalu dihapus
  // setelah uji mutasi menunjukkan ia TIDAK PERNAH TERCAPAI. Kode mati pada
  // jalur keamanan lebih buruk daripada tidak ada kodenya: ia terbaca seperti
  // perlindungan yang sebenarnya tidak ada, dan menutupi kenyataan bahwa
  // syarat pertamalah yang bekerja.
  //
  // Menghapusnya juga lebih benar: "/redirect?url=https://x" adalah path
  // relatif yang sah dan tidak seharusnya ditolak.

  if (n.startsWith('/login')) return BERANDA;

  return n;
}

interface ParamAudit {
  /**
   * `LOGIN_TERTUNDA` dipisahkan dari `LOGIN_GAGAL` dengan sengaja:
   * `periksaBatas` hanya menghitung yang kedua, sehingga gangguan di pihak
   * penyedia auth tercatat lengkap tanpa menghabiskan jatah percobaan
   * pengguna.
   */
  aksi: 'LOGIN' | 'LOGIN_GAGAL' | 'LOGIN_TERTUNDA' | 'GANTI_PASSWORD';
  email: string;
  userId: string | null;
  ip: string | null;
  userAgent: string | null;
  periodeId?: string | null;
  keterangan?: string;
}

/**
 * Menulis satu baris ke `audit_log`.
 *
 * Login bukan mutasi tabel, jadi trigger `fn_audit()` tidak berlaku dan
 * barisnya ditulis langsung. Berjalan lewat klien Prisma yang memakai
 * DATABASE_URL — role `postgres` yang ber-BYPASSRLS — sehingga tidak
 * terhalang policy `audit_log` yang memang tidak memberi hak INSERT kepada
 * siapa pun (INV-06).
 *
 * Kegagalan menulis audit TIDAK menjatuhkan login. Itu keputusan yang
 * disengaja dan berbeda dari `fn_audit()`: di sana audit yang gagal harus
 * menggagalkan mutasinya, karena mutasi tanpa jejak adalah lubang. Di sini,
 * menolak login sah hanya karena audit gagal berarti satu gangguan basis
 * data mengunci seluruh pengurus di luar sistem. Kegagalannya dicatat ke
 * stderr agar terlihat di log Vercel.
 */
async function catatAudit(p: ParamAudit): Promise<void> {
  const nilai = {
    email: p.email,
    ...(p.keterangan ? { keterangan: p.keterangan } : {}),
  };

  try {
    await db.$executeRaw`
      INSERT INTO audit_log (user_id, periode_id, aksi, entitas, entitas_id,
                             nilai_baru, ip_address, user_agent)
      VALUES (
        ${p.userId}::uuid,
        ${p.periodeId ?? null}::uuid,
        ${p.aksi},
        ${ENTITAS_AUTH},
        ${p.email},
        ${JSON.stringify(nilai)}::jsonb,
        ${p.ip}::inet,
        ${p.userAgent}
      )
    `;
  } catch (e) {
    process.stderr.write(
      `[auth] gagal menulis audit ${p.aksi} untuk ${p.email}: ` +
        `${e instanceof Error ? e.message : String(e)}\n`,
    );
  }
}

export { BATAS_PERCOBAAN, kalimatTunggu, normalkanEmail, periksaBatas };
