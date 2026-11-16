import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db/client', () => ({ db: {} }));

const { SkemaKirimBakat } = await import('../mikat/bakat');
const { daftarAngkatan } = await import('../mikat/bidang');

const dasar = {
  nama: 'Rani Uji',
  nim: '3337240001',
  angkatan: '2024',
  bidang: 'OLAHRAGA',
  cabang: 'Futsal',
};

describe('SkemaKirimBakat', () => {
  it('individu: anggota dan nama tim dibuang walau terkirim', () => {
    const p = SkemaKirimBakat.parse({
      ...dasar,
      nama_tim: 'X',
      anggota: [{ nama: 'Ani', nim: '3337240002' }],
    });
    expect(p).toMatchObject({
      bentuk: 'INDIVIDU',
      nama_tim: '',
      anggota: [],
      angkatan: 2024,
      portofolio: null,
    });
  });

  it('tim wajib punya minimal satu anggota ber-NIM sah', () => {
    expect(SkemaKirimBakat.safeParse({ ...dasar, bentuk: 'TIM', anggota: [] }).success).toBe(false);
    expect(
      SkemaKirimBakat.safeParse({ ...dasar, bentuk: 'TIM', anggota: [{ nama: 'Ani', nim: '12' }] })
        .success,
    ).toBe(false);
    const ok = SkemaKirimBakat.parse({
      ...dasar,
      bentuk: 'TIM',
      anggota: [{ nama: 'Ani', nim: '3337240002' }],
    });
    expect(ok.anggota).toHaveLength(1);
  });

  it('menolak NIM bukan angka, bidang asing, dan portofolio bukan http(s)', () => {
    expect(SkemaKirimBakat.safeParse({ ...dasar, nim: '33A7' }).success).toBe(false);
    expect(SkemaKirimBakat.safeParse({ ...dasar, bidang: 'CATUR_AI' }).success).toBe(false);
    expect(SkemaKirimBakat.safeParse({ ...dasar, portofolio: 'javascript:alert(1)' }).success).toBe(
      false,
    );
  });
});

describe('daftarAngkatan', () => {
  it('tahun ini mundur enam tahun', () => {
    expect(daftarAngkatan(2026)).toEqual([2026, 2025, 2024, 2023, 2022, 2021, 2020]);
  });
});
