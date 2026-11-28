import { describe, expect, it } from 'vitest';

import { susunKerja } from '../susun-kerja';
import type { KartuDashboard } from '../types';

const kartu = (kunci: string, ids: string[]): KartuDashboard => ({
  kunci,
  panel: 'ketua',
  judul: kunci,
  tersedia: true,
  data: ids.map((id) => ({ id, label: id })),
});

describe('susunKerja', () => {
  it('memisahkan kendala kritis menjadi strip dan membuang kartu angka dari tab', () => {
    const hasil = susunKerja(
      [
        kartu('approval-antrian', ['p1']),
        kartu('kendala-kritis', ['k1']),
        kartu('keuangan-ringkas', ['x']),
        kartu('aktivitas-terbaru', ['a1']),
      ],
      ['KETUA'],
    );
    expect(hasil.kritis?.map((d) => d.id)).toEqual(['k1']);
    expect(hasil.tab.map((t) => t.kunci)).toEqual(['approval-antrian', 'aktivitas-terbaru']);
  });

  it('kritis null bila pengguna bukan pemantau (kartunya tidak ada)', () => {
    expect(susunKerja([kartu('tugas-saya', ['t1'])], ['ANGGOTA']).kritis).toBeNull();
  });

  it('kendala kritis kosong tetap menghasilkan strip (array kosong), bukan null', () => {
    expect(susunKerja([kartu('kendala-kritis', [])], ['KETUA']).kritis).toEqual([]);
  });

  it('tidak mengulang kartu yang sama dari dua peran', () => {
    const hasil = susunKerja(
      [kartu('approval-antrian', ['p1']), kartu('approval-antrian', ['p1'])],
      ['KETUA', 'SEKUM'],
    );
    expect(hasil.tab).toHaveLength(1);
  });

  it('melewati kartu yang seluruh isinya sudah tampil di tab sebelumnya', () => {
    const hasil = susunKerja(
      [
        kartu('tugas-saya', ['t1', 't2']),
        kartu('deadline-terdekat', ['t1']),
        kartu('kendala-saya', []),
      ],
      ['ANGGOTA'],
    );
    expect(hasil.tab.map((t) => t.kunci)).toEqual(['tugas-saya', 'kendala-saya']);
  });

  it('tautan "Lihat semua" hanya untuk yang berhak', () => {
    const anggota = susunKerja([kartu('audit-terbaru', ['a'])], ['ANGGOTA']);
    const admin = susunKerja([kartu('audit-terbaru', ['a'])], ['ADMIN']);
    expect(anggota.tab[0]?.href).toBeUndefined();
    expect(admin.tab[0]?.href).toBe('/admin/audit');
  });

  it('kartu yang belum tersedia tidak menjadi tab', () => {
    const belum: KartuDashboard = {
      kunci: 'tugas-saya',
      panel: 'anggota',
      judul: 'x',
      tersedia: false,
      menunggu: 'T-000',
    };
    expect(susunKerja([belum], ['ANGGOTA']).tab).toEqual([]);
  });
});
