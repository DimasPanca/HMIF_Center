/**
 * POST /api/lomba/ekstrak — info lomba hybrid (ADR-082). Multipart: `jenis` + `poster` (berkas) ATAU
 * `tautan`. Mengembalikan draf form "Tambah lomba"; TIDAK menyimpan apa pun.
 */
import { konteksSaatIni } from '@/lib/auth/guard';
import { subjekDari } from '@/lib/departemen/konteks';
import { bolehTulisLomba, JENIS_LOMBA, type JenisLomba } from '@/lib/departemen/lomba';
import { gagal, sukses } from '@/lib/http/respond';
import { ekstrakLomba } from '@/lib/radar/ekstrak-lomba';
import { cekPoster } from '@/lib/radar/urai-ekstrak';
import { cekBatas, respons429 } from '@/lib/security/rate-limit';
import { tanggalHariIniJakarta } from '@/lib/utils/format-tanggal';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 90;

const STATUS = { VALIDASI_GAGAL: 422, SUMBER_GAGAL: 422, AI_GAGAL: 503 } as const;

export async function POST(request: Request) {
  const konteks = await konteksSaatIni();
  if (!konteks?.sesi.isActive || !konteks.periodeId)
    return gagal('TIDAK_TERAUTENTIKASI', 'Silakan masuk terlebih dahulu.', { status: 401 });

  const form = await request.formData().catch(() => null);
  if (!form) return gagal('VALIDASI_GAGAL', 'Unggah poster atau tempel tautannya.', { status: 422 });
  const jenis = String(form.get('jenis') ?? '');
  if (!(JENIS_LOMBA as readonly string[]).includes(jenis)) return gagal('VALIDASI_GAGAL', 'Jenis lomba tidak sah.', { status: 422 });
  if (!bolehTulisLomba(await subjekDari(konteks), jenis as JenisLomba))
    return gagal('DILARANG', 'Departemen Anda tidak mengelola daftar lomba ini.', { status: 403 });

  const batas = await cekBatas(`ekstrak-lomba:${konteks.sesi.userId}`, 20, 60 * 60);
  if (!batas.ok) return respons429(batas, 'Sudah 20 kali dalam sejam. Coba lagi nanti atau isi manual.');

  const berkas = form.get('poster');
  let poster: { mime: string; data: Buffer } | undefined;
  if (berkas instanceof File && berkas.size > 0) {
    const salah = cekPoster(berkas);
    if (salah) return gagal('VALIDASI_GAGAL', salah, { status: 422 });
    poster = { mime: berkas.type, data: Buffer.from(await berkas.arrayBuffer()) };
  }
  const tautan = String(form.get('tautan') ?? '').trim().slice(0, 1000);

  const h = await ekstrakLomba({ jenis: jenis as JenisLomba, hariIni: tanggalHariIniJakarta(), ...(poster ? { poster } : { tautan }) });
  if (!h.ok) return gagal(h.kode, h.pesan, { status: STATUS[h.kode] });
  return sukses(h.nilai);
}
