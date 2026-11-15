/**
 * Aturan kecil fitur departemen (docs/ai/FITUR_DEPARTEMEN.md). Modul murni.
 */

import { sisaHari } from './validator';

/** RnD: lomba baru bisa dipilih untuk mentoring bila tenggatnya minimal 15 hari lagi. */
export const MIN_HARI_MENTORING = 15;

export function bolehDipilihMentoring(
  tenggat: string,
  hariIni: string,
): { boleh: true } | { boleh: false; alasan: string } {
  const sisa = sisaHari(tenggat, hariIni);
  if (sisa === null) return { boleh: false, alasan: 'Tanggal tenggat tidak sah.' };
  if (sisa < MIN_HARI_MENTORING) {
    return {
      boleh: false,
      alasan:
        sisa < 0
          ? 'Tenggat lomba sudah lewat.'
          : `Tenggat tinggal ${sisa} hari. Mentoring butuh minimal ${MIN_HARI_MENTORING} hari.`,
    };
  }
  return { boleh: true };
}

/** RnD memilih satu lomba per bulan: kunci bulan `YYYY-MM` dari tanggal pemilihan. */
export function kunciBulan(tanggal: string): string {
  return tanggal.slice(0, 7);
}

// ---------------------------------------------------------------------------
// Internal: daftar wisudawan ditempel dari wisuda.untirta.ac.id
// ---------------------------------------------------------------------------

export interface BarisWisudawan {
  nama: string;
  jenisKelamin: 'Laki-laki' | 'Perempuan' | null;
  angkatan: number | null;
}

/**
 * Mengurai tabel yang disalin dari halaman data wisudawan (kolom: No, Nama Lengkap, Jenis
 * Kelamin, Angkatan). Situs itu dijaga Cloudflare sehingga tidak bisa dibuka server; pengurus
 * menyalin tabelnya dan menempelkannya. Pemisah kolom boleh tab atau dua spasi lebih. Baris
 * judul dan baris kosong dilewati; nama yang sama tidak diulang.
 */
export function uraiTempelWisudawan(teks: string): BarisWisudawan[] {
  const hasil: BarisWisudawan[] = [];
  const terlihat = new Set<string>();
  for (const mentah of teks.split(/\r?\n/)) {
    const sel = mentah
      .split(/\t+|\s{2,}/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sel.length === 0) continue;
    if (/^no\.?$/i.test(sel[0]!) || sel.some((s) => /^nama lengkap$/i.test(s))) continue;
    if (/^\d+\.?$/.test(sel[0]!)) sel.shift();
    const nama = sel[0];
    if (!nama || !/[a-z]/i.test(nama) || /^\d+$/.test(nama)) continue;

    const kelamin = sel.find((s) => /^(laki-?\s?laki|perempuan)$/i.test(s));
    const tahun = sel.find((s) => /^(19|20)\d{2}$/.test(s));
    const rapi = nama.replace(/\s+/g, ' ');
    const kunci = rapi.toLowerCase();
    if (terlihat.has(kunci)) continue;
    terlihat.add(kunci);
    hasil.push({
      nama: rapi,
      jenisKelamin: kelamin ? (/^p/i.test(kelamin) ? 'Perempuan' : 'Laki-laki') : null,
      angkatan: tahun ? Number(tahun) : null,
    });
  }
  return hasil;
}

/** Nama dibandingkan tanpa peduli huruf besar, gelar di belakang koma, dan spasi ganda. */
export function kunciNama(nama: string): string {
  return nama
    .split(',')[0]!
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mencocokkan wisudawan dengan data mahasiswa (nama + tahun masuk). Cocok hanya bila namanya
 * sama persis setelah dinormalkan DAN angkatannya tidak bertentangan; nama kembar dengan
 * angkatan berbeda dibedakan oleh angkatan. Yang ragu dikembalikan tanpa NIM agar dicek manusia.
 */
export function cocokkanWisudawan<M extends { nama: string; nim: string; tahunMasuk: number }>(
  wisudawan: readonly BarisWisudawan[],
  mahasiswa: readonly M[],
): { wisudawan: BarisWisudawan; mahasiswa: M | null }[] {
  const peta = new Map<string, M[]>();
  for (const m of mahasiswa) {
    const k = kunciNama(m.nama);
    peta.set(k, [...(peta.get(k) ?? []), m]);
  }
  return wisudawan.map((w) => {
    const calon = (peta.get(kunciNama(w.nama)) ?? []).filter(
      (m) => w.angkatan === null || m.tahunMasuk === w.angkatan,
    );
    return { wisudawan: w, mahasiswa: calon.length === 1 ? calon[0]! : null };
  });
}
