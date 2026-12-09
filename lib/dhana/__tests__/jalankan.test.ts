import { describe, expect, it, vi } from 'vitest';

import { REGISTRI } from '@/lib/dhana/agent/aksi';
import { jalankanDraf } from '@/lib/dhana/agent/jalankan';
import type { DrafKlien } from '@/lib/dhana/agent/susun';

const isiForm = REGISTRI['form.buat']!.skemaAi.parse({
  kategori: 'LAINNYA',
  judul: 'Pendaftaran Studi Banding',
  struktur: { bagian: [{ id: 'a', pertanyaan: [{ id: 'q', tipe: 'TEKS_SINGKAT', judul: 'Nama' }] }] },
});
const drafForm: DrafKlien = {
  aksi: 'form.buat',
  label: 'Buat formulir',
  ringkasan: 'x',
  isi: isiForm,
  rujukan: [{ medan: 'kepanitiaan_id', jenis: 'kepanitiaan', wajib: false, terpilih: null, opsi: [] }],
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe('jalankanDraf (ADR-080)', () => {
  it('isi tidak sah → tahap 0 tanpa fetch', async () => {
    const f = vi.fn();
    expect(await jalankanDraf(drafForm, { ...isiForm, judul: '' }, {}, f)).toMatchObject({ ok: false, tahap: 0 });
    expect(f).not.toHaveBeenCalled();
  });

  it('rujukan wajib kosong → tahap 0 "Pilih … dulu." tanpa fetch', async () => {
    const f = vi.fn();
    const wajib = { ...drafForm, rujukan: [{ ...drafForm.rujukan[0]!, wajib: true }] };
    const h = await jalankanDraf(wajib, isiForm, { kepanitiaan_id: null }, f);
    expect(h).toMatchObject({ ok: false, tahap: 0 });
    expect((h as { pesan: string }).pesan).toMatch(/^Pilih .+ dulu\.$/);
    expect(f).not.toHaveBeenCalled();
  });

  it('langkah 2 gagal → pesan + tautanSebagian ke builder', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ ok: true, data: { id: 'F1' } }, 201))
      .mockResolvedValueOnce(json({ ok: false, error: { code: 'X', message: 'gagal simpan' } }, 422));
    const h = await jalankanDraf(drafForm, isiForm, { kepanitiaan_id: null }, f);
    expect(h).toMatchObject({ ok: false, tahap: 1, pesan: 'gagal simpan' });
    expect((h as { tautanSebagian: string }).tautanSebagian).toContain('F1');
    expect(f.mock.calls[1]![0]).toBe('/api/form/F1');
    expect(f.mock.calls[0]![1].headers['X-Via']).toBe('dhana');
  });

  it('semua langkah berhasil → tautan hasil', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ ok: true, data: { id: 'F2' } }, 201)).mockResolvedValueOnce(json({ ok: true, data: { updated_at: 'x' } }));
    expect(await jalankanDraf(drafForm, isiForm, { kepanitiaan_id: null }, f)).toEqual({ ok: true, tautan: '/form/F2' });
    expect(f.mock.calls[1]![1].method).toBe('PUT');
  });

  it('jaringan putus di langkah 1 → tahap 0 tanpa tautanSebagian', async () => {
    const f = vi.fn().mockRejectedValueOnce(new Error('offline'));
    const h = await jalankanDraf(drafForm, isiForm, { kepanitiaan_id: null }, f);
    expect(h).toMatchObject({ ok: false, tahap: 0 });
    expect('tautanSebagian' in h).toBe(false);
  });
});

describe('jalankanDraf: {id} di body (ADR-080)', () => {
  it('gantt: {id} grup diganti di body langkah berikutnya; tautan memakai rujukan chart', async () => {
    const C = 'aaaaaaaa-0000-4000-8000-0000000000c1';
    const isi = REGISTRI['gantt.task']!.skemaAi.parse({ grup: 'G', tasks: [{ nama: 'T', tanggal_mulai: '2027-01-01', tanggal_selesai: '2027-01-02' }] });
    const draf: DrafKlien = { aksi: 'gantt.task', label: 'x', ringkasan: 'x', isi, rujukan: [{ medan: 'chartId', jenis: 'chart_gantt', wajib: true, terpilih: C, opsi: [] }] };
    const f = vi.fn().mockResolvedValueOnce(json({ ok: true, data: { id: 'GR1' } }, 201)).mockResolvedValueOnce(json({ ok: true, data: { id: 'T1' } }, 201));
    expect(await jalankanDraf(draf, isi, { chartId: C }, f)).toEqual({ ok: true, tautan: `/gantt/${C}` });
    expect(JSON.parse(f.mock.calls[1]![1].body).data.group_id).toBe('GR1');
  });
});
