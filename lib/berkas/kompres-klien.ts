/**
 * Kompresi pertama di BROWSER sebelum unggah (ADR-077). Gambar diubah ke JPEG, sisi terpanjang
 * ≤ 1600 px, kualitas diturunkan sampai ≤ 700 KB, supaya unggahan ringan di kuota HP. PDF tidak
 * diubah, hanya dicek ukurannya (≤ 1 MB). Server tetap mengompres ulang (`kompres.ts`).
 */

export const MAKS_PILIH_BYTE = 15 * 1024 * 1024;
export const MAKS_PDF_KLIEN_BYTE = 1024 * 1024;
const TARGET_BYTE = 700 * 1024;
const SISI_MAKS = 1600;

export type HasilKompresKlien = { ok: true; berkas: File; asli: number } | { ok: false; pesan: string };

export const formatUkuran = (b: number) =>
  b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

function keBlob(kanvas: HTMLCanvasElement, kualitas: number): Promise<Blob | null> {
  return new Promise((r) => kanvas.toBlob((b) => r(b), 'image/jpeg', kualitas));
}

export async function kompresDiBrowser(berkas: File, bolehPdf = true): Promise<HasilKompresKlien> {
  if (berkas.size > MAKS_PILIH_BYTE) return { ok: false, pesan: 'Berkas terlalu besar (maksimal 15 MB).' };
  const pdf = berkas.type === 'application/pdf' || /\.pdf$/i.test(berkas.name);
  if (pdf) {
    if (!bolehPdf) return { ok: false, pesan: 'Unggah foto berformat JPG atau PNG.' };
    if (berkas.size > MAKS_PDF_KLIEN_BYTE)
      return { ok: false, pesan: `PDF ${formatUkuran(berkas.size)}; maksimal 1 MB. Unggah foto sertifikatnya (JPG) saja.` };
    return { ok: true, berkas, asli: berkas.size };
  }
  if (!berkas.type.startsWith('image/'))
    return { ok: false, pesan: bolehPdf ? 'Pilih berkas JPG, PNG, atau PDF.' : 'Pilih foto JPG atau PNG.' };

  let gambar: ImageBitmap;
  try {
    gambar = await createImageBitmap(berkas, { imageOrientation: 'from-image' });
  } catch {
    // Format yang tidak dikenal browser (mis. HEIC di sebagian peramban): kirim apa adanya, server
    // yang mengubahnya bila bisa.
    return berkas.size <= 5 * 1024 * 1024
      ? { ok: true, berkas, asli: berkas.size }
      : { ok: false, pesan: 'Format foto tidak didukung. Pilih JPG atau PNG.' };
  }
  const skala = Math.min(1, SISI_MAKS / Math.max(gambar.width, gambar.height));
  const kanvas = document.createElement('canvas');
  kanvas.width = Math.round(gambar.width * skala);
  kanvas.height = Math.round(gambar.height * skala);
  const k = kanvas.getContext('2d');
  if (!k) return { ok: true, berkas, asli: berkas.size };
  k.fillStyle = '#ffffff';
  k.fillRect(0, 0, kanvas.width, kanvas.height);
  k.drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
  gambar.close();

  let hasil: Blob | null = null;
  for (const q of [0.82, 0.74, 0.66, 0.58, 0.5]) {
    hasil = await keBlob(kanvas, q);
    if (hasil && hasil.size <= TARGET_BYTE) break;
  }
  if (!hasil) return { ok: false, pesan: 'Foto gagal diproses. Coba foto lain.' };
  const nama = berkas.name.replace(/\.[^.]+$/, '') + '.jpg';
  return { ok: true, berkas: new File([hasil], nama, { type: 'image/jpeg' }), asli: berkas.size };
}
