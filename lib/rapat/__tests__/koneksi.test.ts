import { describe, expect, it } from 'vitest';

import { jedaSambungUlangMs, nilaiKualitas, persenHilang, pesanGalatPerangkat, ringkasStatistik } from '../koneksi';

describe('jedaSambungUlangMs', () => {
  it('percobaan pertama segera, lalu berlipat dua sampai 15 detik', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 9].map(jedaSambungUlangMs)).toEqual([0, 1000, 2000, 4000, 8000, 15000, 15000, 15000]);
  });
});

describe('nilaiKualitas', () => {
  it('baik bila semua rendah atau tidak diketahui', () => {
    expect(nilaiKualitas({ rttMs: 80, hilangPersen: 0.5, jitterMs: 10 })).toBe('baik');
    expect(nilaiKualitas({ rttMs: null, hilangPersen: null, jitterMs: null })).toBe('baik');
  });
  it('sedang dan buruk mengikuti ambang terburuk', () => {
    expect(nilaiKualitas({ rttMs: 350, hilangPersen: 0, jitterMs: 0 })).toBe('sedang');
    expect(nilaiKualitas({ rttMs: 50, hilangPersen: 3, jitterMs: 0 })).toBe('sedang');
    expect(nilaiKualitas({ rttMs: 50, hilangPersen: 10, jitterMs: 0 })).toBe('buruk');
    expect(nilaiKualitas({ rttMs: 700, hilangPersen: 0, jitterMs: 0 })).toBe('buruk');
  });
});

describe('persenHilang', () => {
  it('dihitung dari selisih dua cuplikan; tanpa cuplikan lama = null', () => {
    expect(persenHilang(null, { hilang: 5, terima: 100 })).toBeNull();
    expect(persenHilang({ hilang: 5, terima: 100 }, { hilang: 15, terima: 190 })).toBe(10);
    expect(persenHilang({ hilang: 5, terima: 100 }, { hilang: 5, terima: 100 })).toBeNull();
  });
});

describe('ringkasStatistik', () => {
  it('membaca pasangan kandidat terpilih, jalur relay, jitter audio, dan paket hilang', () => {
    const r = ringkasStatistik([
      { type: 'transport', id: 'T1', selectedCandidatePairId: 'CP1' },
      { type: 'candidate-pair', id: 'CP1', currentRoundTripTime: 0.12, localCandidateId: 'L1', nominated: true, state: 'succeeded' },
      { type: 'local-candidate', id: 'L1', candidateType: 'relay' },
      { type: 'inbound-rtp', id: 'A', kind: 'audio', packetsLost: 3, packetsReceived: 97, jitter: 0.02 },
      { type: 'inbound-rtp', id: 'V', kind: 'video', packetsLost: 1, packetsReceived: 99, jitter: 0.5 },
      { type: 'remote-inbound-rtp', id: 'R', fractionLost: 0.04 },
    ]);
    expect(r.rttMs).toBeCloseTo(120);
    expect(r.jalur).toBe('relay');
    expect(r.jitterMs).toBeCloseTo(20);
    expect(r.masuk).toEqual({ hilang: 4, terima: 196 });
    expect(r.hilangKeluarPersen).toBeCloseTo(4);
  });
  it('tanpa transport memakai pasangan nominated; tanpa data = null', () => {
    const r = ringkasStatistik([
      { type: 'candidate-pair', id: 'CP', currentRoundTripTime: 0.05, localCandidateId: 'L', nominated: true, state: 'succeeded' },
      { type: 'local-candidate', id: 'L', candidateType: 'srflx' },
    ]);
    expect(r.jalur).toBe('langsung');
    expect(ringkasStatistik([])).toMatchObject({ rttMs: null, jalur: null, jitterMs: null });
  });
});

describe('pesanGalatPerangkat', () => {
  it('menyebut langkah perbaikan sesuai jenis galat', () => {
    expect(pesanGalatPerangkat('NotAllowedError', 'mic')).toContain('ikon gembok');
    expect(pesanGalatPerangkat('NotReadableError', 'kamera')).toContain('aplikasi lain');
    expect(pesanGalatPerangkat('NotFoundError', 'mic')).toContain('headset');
    expect(pesanGalatPerangkat(undefined, 'mic')).toContain('Pengaturan perangkat');
  });
});
