import { describe, expect, it } from 'vitest';

import { aksiUntuk } from '@/lib/dhana/agent/aksi';
import { susunDraf } from '@/lib/dhana/agent/susun';
import { instruksiAgent } from '@/lib/dhana/prompt';

const ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const isiForm = {
  kategori: 'PENDAFTARAN',
  judul: 'Pendaftaran Peserta Makrab',
  struktur: { bagian: [{ id: 'x', pertanyaan: [{ id: 'n', tipe: 'TEKS_SINGKAT', judul: 'Nama' }] }] },
};

describe('susunDraf (ADR-080)', () => {
  it('aksi terlarang/tak dikenal → terlarang', () => {
    expect(susunDraf({ jenis: 'draf', aksi: 'rab.buat', ringkasan: 'x', isi: {}, rujukan: {} }, ['KADEPT'], {} as never)).toMatchObject({ ok: false, terlarang: true });
  });

  it('aksi terdaftar tapi tanpa izin → terlarang', () => {
    expect(susunDraf({ jenis: 'draf', aksi: 'form.buat', ringkasan: 'x', isi: isiForm, rujukan: {} }, ['BPH'], {} as never)).toMatchObject({ ok: false, terlarang: true });
  });

  it('isi gagal skemaAi → galat bukan terlarang', () => {
    const h = susunDraf({ jenis: 'draf', aksi: 'form.buat', ringkasan: 'x', isi: { judul: '' }, rujukan: {} }, ['KADEPT'], {} as never);
    expect(h.ok).toBe(false);
    expect('terlarang' in h).toBe(false);
  });

  it('draf sah → DrafKlien dengan opsi rujukan dan terpilih terpetakan', () => {
    const opsi = { kepanitiaan: [{ id: ID, nama: 'Makrab 2026' }] };
    const h = susunDraf({ jenis: 'draf', aksi: 'form.buat', ringkasan: 'Form makrab', isi: isiForm, rujukan: { kepanitiaan_id: 'makrab 2026' } }, ['KADEPT'], opsi as never);
    expect(h.ok).toBe(true);
    if (!h.ok) return;
    expect(h.draf).toMatchObject({ aksi: 'form.buat', label: 'Buat formulir', ringkasan: 'Form makrab' });
    expect(h.draf.rujukan).toEqual([{ medan: 'kepanitiaan_id', jenis: 'kepanitiaan', wajib: false, terpilih: ID, opsi: opsi.kepanitiaan }]);
    expect((h.draf.isi as { judul: string }).judul).toBe('Pendaftaran Peserta Makrab');
  });
});

describe('instruksiAgent (ADR-080)', () => {
  const s = instruksiAgent([], 'Budi', aksiUntuk(['KADEPT']), { kepanitiaan: [{ nama: 'Makrab' }] } as never);
  it('tidak memuat uuid', () => {
    expect(s).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });
  it('memuat aturan amplop, aksi, skema, nama rujukan, dan larangan', () => {
    expect(s).toContain('"jenis"');
    expect(s).toContain('form.buat');
    expect(s).toContain('"kategori"');
    expect(s).toContain('Makrab');
    expect(s).toMatch(/maksimal 4/i);
    expect(s).toMatch(/nama orang/i);
    expect(s).toMatch(/RAB|LPJ/);
  });
});
