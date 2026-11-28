import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db/client', () => ({ db: {} }));

const { cocokTepercaya, cocokTemaTeknologi } = await import('../rnd/mentoring');
const { bolehDipilihMentoring } = await import('@/lib/radar/aturan');

const daftar = [
  { nama: 'Gemastik', kata_kunci: 'gemastik' },
  { nama: 'INC (Indonesia National Contest)', kata_kunci: 'inc,indonesia national contest' },
  { nama: 'Tanpa kunci', kata_kunci: '' },
];

describe('penyelenggara tepercaya', () => {
  it('mencocokkan kata kunci di nama atau penyelenggara lomba, tanpa peduli huruf besar', () => {
    expect(
      cocokTepercaya(
        { nama: 'GEMASTIK XIX 2026 - Pemrograman', penyelenggara: 'Kemdiktisaintek' },
        daftar,
      ),
    ).toBe('Gemastik');
    expect(
      cocokTepercaya({ nama: 'Lomba CP', penyelenggara: 'Indonesia National Contest' }, daftar),
    ).toBe('INC (Indonesia National Contest)');
    expect(cocokTepercaya({ nama: 'Lomba Esai Lokal', penyelenggara: 'BEM' }, daftar)).toBeNull();
  });

  it('kata kunci kosong memakai nama penyelenggara', () => {
    expect(cocokTepercaya({ nama: 'Hackathon Tanpa Kunci 2026', penyelenggara: '' }, daftar)).toBe(
      'Tanpa kunci',
    );
  });
});

describe('tema prioritas RnD', () => {
  it('mengenali hackathon, ML, AI, web; tidak salah tangkap kata yang mengandung "ai"', () => {
    expect(cocokTemaTeknologi('National Hackathon 2026')).toBe(true);
    expect(cocokTemaTeknologi('Lomba Machine Learning')).toBe(true);
    expect(cocokTemaTeknologi('AI Challenge')).toBe(true);
    expect(cocokTemaTeknologi('Web Development Competition')).toBe(true);
    expect(cocokTemaTeknologi('Lomba Fotografi Pantai')).toBe(false);
  });
});

describe('aturan H-15', () => {
  it('tepat 15 hari boleh, 14 hari tidak, lewat tenggat tidak', () => {
    expect(bolehDipilihMentoring('2026-12-13', '2026-11-28')).toEqual({ boleh: true });
    expect(bolehDipilihMentoring('2026-12-12', '2026-11-28').boleh).toBe(false);
    expect(bolehDipilihMentoring('2026-11-20', '2026-11-28').boleh).toBe(false);
  });
});
