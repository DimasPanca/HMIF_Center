/**
 * koneksi — logika murni kestabilan media Rapat Daring (ADR-084, rombak 2026-12-11): jeda sambung ulang, nilai
 * kualitas koneksi dari statistik WebRTC, dan pesan galat perangkat yang bisa ditindaklanjuti pengguna.
 * Tanpa akses peramban; dipakai `useMediaRapat` dan diuji unit.
 */

/** Berapa kali sambung ulang otomatis dicoba sebelum pengguna diminta menekan "Sambungkan ulang". */
export const MAKS_SAMBUNG_ULANG = 6;
/** Koneksi `disconnected` sering pulih sendiri (Wi-Fi berpindah sebentar); tunggu sekian sebelum membangun ulang. */
export const TENGGANG_TERSENDAT_MS = 5000;
/** Koneksi baru yang tidak tersambung dalam waktu ini dianggap gagal (mis. UDP diblokir jaringan kampus). */
export const BATAS_MENYAMBUNG_MS = 15_000;
/** Jeda sebelum trek remote yang gagal ditarik dicoba lagi (trek pengirim mungkin belum aktif di SFU). */
export const JEDA_TARIK_ULANG_MS = 3000;

/** Jeda sambung ulang ke-`percobaan` (0 = segera): 0, 1, 2, 4, 8, 15, 15 … detik. */
export function jedaSambungUlangMs(percobaan: number): number {
  if (percobaan <= 0) return 0;
  return Math.min(1000 * 2 ** (percobaan - 1), 15_000);
}

export type KualitasKoneksi = 'baik' | 'sedang' | 'buruk';

/** Nilai kualitas dari RTT (ms), paket hilang (%), dan jitter (ms). Nilai null = tidak diketahui, diabaikan. */
export function nilaiKualitas(o: { rttMs: number | null; hilangPersen: number | null; jitterMs: number | null }): KualitasKoneksi {
  const rtt = o.rttMs ?? 0;
  const hilang = o.hilangPersen ?? 0;
  const jitter = o.jitterMs ?? 0;
  if (rtt > 600 || hilang > 8 || jitter > 80) return 'buruk';
  if (rtt > 300 || hilang > 2 || jitter > 30) return 'sedang';
  return 'baik';
}

/** Persentase paket hilang di antara dua cuplikan kumulatif (packetsLost/packetsReceived). */
export function persenHilang(
  sebelum: { hilang: number; terima: number } | null,
  sesudah: { hilang: number; terima: number },
): number | null {
  if (!sebelum) return null;
  const hilang = Math.max(0, sesudah.hilang - sebelum.hilang);
  const terima = Math.max(0, sesudah.terima - sebelum.terima);
  const total = hilang + terima;
  return total > 0 ? (hilang / total) * 100 : null;
}

export interface RingkasStatistik {
  rttMs: number | null;
  jitterMs: number | null;
  /** Kumulatif paket audio/video masuk. */
  masuk: { hilang: number; terima: number };
  /** Paket keluar yang dilaporkan hilang oleh SFU (fractionLost terbesar, %). */
  hilangKeluarPersen: number | null;
  jalur: 'langsung' | 'relay' | null;
}

type Laporan = Record<string, unknown> & { type?: string; id?: string };

/**
 * Ringkas laporan `RTCPeerConnection.getStats()` (sudah diubah ke larik) menjadi angka yang dipakai indikator
 * koneksi. Pasangan kandidat terpilih dicari lewat `transport.selectedCandidatePairId`, lalu pasangan nominated.
 */
export function ringkasStatistik(laporan: Laporan[]): RingkasStatistik {
  const perId = new Map<string, Laporan>();
  for (const r of laporan) if (typeof r.id === 'string') perId.set(r.id, r);
  const angka = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

  let pasangan: Laporan | undefined;
  for (const r of laporan) {
    if (r.type === 'transport' && typeof r.selectedCandidatePairId === 'string') pasangan = perId.get(r.selectedCandidatePairId);
  }
  pasangan ??= laporan.find((r) => r.type === 'candidate-pair' && r.nominated === true && r.state === 'succeeded');

  const rtt = angka(pasangan?.currentRoundTripTime);
  const lokal = typeof pasangan?.localCandidateId === 'string' ? perId.get(pasangan.localCandidateId) : undefined;
  const jenis = lokal?.candidateType;
  const jalur = jenis === 'relay' ? 'relay' : jenis ? 'langsung' : null;

  let hilang = 0;
  let terima = 0;
  let jitter: number | null = null;
  let hilangKeluar: number | null = null;
  for (const r of laporan) {
    if (r.type === 'inbound-rtp') {
      hilang += angka(r.packetsLost) ?? 0;
      terima += angka(r.packetsReceived) ?? 0;
      const j = angka(r.jitter);
      if (j !== null && r.kind === 'audio') jitter = Math.max(jitter ?? 0, j * 1000);
    }
    if (r.type === 'remote-inbound-rtp') {
      const f = angka(r.fractionLost);
      if (f !== null) hilangKeluar = Math.max(hilangKeluar ?? 0, f * 100);
    }
  }
  return { rttMs: rtt === null ? null : rtt * 1000, jitterMs: jitter, masuk: { hilang, terima }, hilangKeluarPersen: hilangKeluar, jalur };
}

/** Pesan galat getUserMedia yang menyebut langkah perbaikan, bukan sekadar "gagal". */
export function pesanGalatPerangkat(namaGalat: string | undefined, jenis: 'mic' | 'kamera'): string {
  const alat = jenis === 'mic' ? 'Mikrofon' : 'Kamera';
  switch (namaGalat) {
    case 'NotAllowedError':
    case 'SecurityError':
      return `Izin ${alat.toLowerCase()} ditolak. Klik ikon gembok di bilah alamat, izinkan ${alat.toLowerCase()}, lalu coba lagi.`;
    case 'NotFoundError':
    case 'OverconstrainedError':
      return `${alat} tidak ditemukan. Pasang ${jenis === 'mic' ? 'mikrofon atau headset' : 'kamera'} lalu coba lagi.`;
    case 'NotReadableError':
    case 'AbortError':
      return `${alat} sedang dipakai aplikasi lain (mis. Zoom atau WhatsApp). Tutup aplikasi itu lalu coba lagi.`;
    case 'TidakDidukung':
      return `Peramban ini tidak bisa memakai ${alat.toLowerCase()}. Pakai Chrome, Edge, atau Safari terbaru.`;
    default:
      return `${alat} tidak bisa dipakai. Coba lagi atau pilih perangkat lain di Pengaturan perangkat.`;
  }
}
