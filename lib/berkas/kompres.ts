/**
 * Kompresi berkas unggahan form publik di SERVER (ADR-077): sertifikat bakat, foto penyerahan dan
 * sertifikat prestasi. Ini kompresi kedua — browser sudah mengecilkan gambar sebelum mengirim
 * (`kompres-klien.ts`); server tidak memercayai itu dan mengompres ulang sebelum menyimpan.
 *
 *   Gambar (JPEG/PNG/WebP/HEIC yang bisa dibaca sharp) → JPEG, sisi terpanjang ≤ 1600 px, kualitas
 *   diturunkan bertahap sampai ≤ 400 KB; metadata EXIF (lokasi kamera dsb.) dibuang.
 *   PDF → tidak bisa dikompres tanpa dependency tambahan; dibatasi ≤ 1 MB dan disimpan apa adanya.
 * Jenis dikenali dari isi berkas (`file-type`), bukan dari nama atau MIME kiriman klien.
 */

import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';

if (typeof window !== 'undefined') throw new Error('lib/berkas/kompres.ts adalah modul server-only.');

/** Batas kiriman mentah dari browser (setelah kompresi klien, normalnya jauh di bawah ini). */
export const MAKS_KIRIM_BYTE = 5 * 1024 * 1024;
/** Batas gambar yang disimpan setelah kompresi server. */
export const MAKS_GAMBAR_BYTE = 400 * 1024;
/** Batas PDF (disimpan tanpa kompresi). */
export const MAKS_PDF_BYTE = 1024 * 1024;
const SISI_MAKS = 1600;

export type HasilKompres =
  | { ok: true; isi: Buffer; mime: 'image/jpeg' | 'application/pdf'; ekstensi: 'jpg' | 'pdf' }
  | { ok: false; pesan: string };

/** `bolehPdf`: false untuk foto penyerahan penghargaan (harus gambar). */
export async function kompresBerkas(mentah: Buffer, bolehPdf = true): Promise<HasilKompres> {
  if (mentah.length === 0) return { ok: false, pesan: 'Berkas kosong.' };
  if (mentah.length > MAKS_KIRIM_BYTE) return { ok: false, pesan: 'Berkas terlalu besar (maksimal 5 MB).' };
  const jenis = await fileTypeFromBuffer(mentah);

  if (jenis?.mime === 'application/pdf') {
    if (!bolehPdf) return { ok: false, pesan: 'Unggah foto berformat JPG atau PNG.' };
    if (mentah.length > MAKS_PDF_BYTE)
      return { ok: false, pesan: 'PDF maksimal 1 MB. Kecilkan dulu atau unggah foto sertifikatnya (JPG).' };
    return { ok: true, isi: mentah, mime: 'application/pdf', ekstensi: 'pdf' };
  }
  if (!jenis || !/^image\/(jpeg|png|webp|heic|heif|avif)$/.test(jenis.mime))
    return { ok: false, pesan: bolehPdf ? 'Berkas harus JPG, PNG, atau PDF.' : 'Berkas harus JPG atau PNG.' };

  try {
    const dasar = sharp(mentah, { failOn: 'error' }).rotate();
    let sisi = SISI_MAKS;
    for (let percobaan = 0; percobaan < 6; percobaan++) {
      const kualitas = [78, 70, 62, 55, 55, 50][percobaan]!;
      if (percobaan === 4) sisi = 1200;
      if (percobaan === 5) sisi = 1000;
      const isi = await dasar
        .clone()
        .resize({ width: sisi, height: sisi, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: kualitas, mozjpeg: true })
        .toBuffer();
      if (isi.length <= MAKS_GAMBAR_BYTE || percobaan === 5) {
        if (isi.length > MAKS_GAMBAR_BYTE * 1.5) return { ok: false, pesan: 'Gambar tidak bisa dikecilkan. Coba foto lain.' };
        return { ok: true, isi, mime: 'image/jpeg', ekstensi: 'jpg' };
      }
    }
  } catch {
    return { ok: false, pesan: 'Gambar rusak atau tidak bisa dibaca.' };
  }
  return { ok: false, pesan: 'Gambar tidak bisa dikecilkan. Coba foto lain.' };
}
