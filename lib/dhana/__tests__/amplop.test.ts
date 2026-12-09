import { describe, expect, it } from 'vitest';

import { uraiAmplop } from '@/lib/dhana/agent/amplop';

describe('amplop JSON Dhana (ADR-080)', () => {
  it('mengurai amplop dalam pagar ```json', () => {
    const h = uraiAmplop('```json\n{"jenis":"jawaban","teks":"hai"}\n```');
    expect(h).toEqual({ ok: true, amplop: { jenis: 'jawaban', teks: 'hai' } });
  });

  it('mengambil objek terluar walau ada teks di sekitarnya', () => {
    const h = uraiAmplop('Berikut:\n{"jenis":"jawaban","teks":"a {b} c"}\nSelesai.');
    expect(h).toEqual({ ok: true, amplop: { jenis: 'jawaban', teks: 'a {b} c' } });
  });

  it('menolak jenis tak dikenal dan JSON rusak dengan pesan galat', () => {
    const a = uraiAmplop('{"jenis":"hapus"}');
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.galat.length).toBeGreaterThan(0);
    expect(uraiAmplop('bukan json').ok).toBe(false);
  });

  it('pertanyaan dibatasi 1-4 butir', () => {
    const butir = Array.from({ length: 5 }, (_, i) => ({ id: `b${i}`, tanya: 'Tanya apa?', tipe: 'teks' }));
    expect(uraiAmplop(JSON.stringify({ jenis: 'pertanyaan', pengantar: '', butir })).ok).toBe(false);
    const h = uraiAmplop(JSON.stringify({ jenis: 'pertanyaan', pengantar: '', butir: butir.slice(0, 2) }));
    expect(h.ok && h.amplop.jenis === 'pertanyaan' && h.amplop.butir[0]).toMatchObject({ opsi: [], boleh_lainnya: true });
  });

  it('draf: rujukan bawaan objek kosong', () => {
    const h = uraiAmplop(JSON.stringify({ jenis: 'draf', aksi: 'form.buat', ringkasan: 'Form', isi: { judul: 'x' } }));
    expect(h).toEqual({ ok: true, amplop: { jenis: 'draf', aksi: 'form.buat', ringkasan: 'Form', isi: { judul: 'x' }, rujukan: {} } });
  });
});
