import { describe, expect, it } from 'vitest';

import { uraiAmplop } from '@/lib/dhana/agent/amplop';
import { penyediaPalsu } from '@/lib/dhana/penyedia-palsu';

const tanya = async (teks: string) => {
  const r = await penyediaPalsu.tanya('s', [{ peran: 'pengguna', teks }], AbortSignal.timeout(1000));
  const h = uraiAmplop(r.jawaban ?? '');
  if (!h.ok) throw new Error(h.galat);
  return h.amplop;
};

describe('penyedia palsu (ADR-080)', () => {
  it('studi banding → pertanyaan 2 butir', async () => {
    const a = await tanya('bikinin form pendaftaran studi banding');
    expect(a.jenis === 'pertanyaan' && a.butir.length).toBe(2);
  });
  it('Jawaban: → draf form.buat berjudul Pendaftaran Studi Banding, 3 pertanyaan', async () => {
    const a = await tanya('Jawaban: tujuan = UI; kuota = Tidak');
    expect(a.jenis).toBe('draf');
    if (a.jenis !== 'draf') return;
    expect(a.aksi).toBe('form.buat');
    expect(a.isi.judul).toBe('Pendaftaran Studi Banding');
    const s = a.isi.struktur as { bagian: { pertanyaan: unknown[] }[] };
    expect(s.bagian).toHaveLength(1);
    expect(s.bagian[0]!.pertanyaan).toHaveLength(3);
  });
  it('draf rab → aksi rab.buat; lainnya → jawaban', async () => {
    expect(await tanya('buat draf rab')).toMatchObject({ jenis: 'draf', aksi: 'rab.buat' });
    expect(await tanya('halo')).toEqual({ jenis: 'jawaban', teks: 'Halo dari penyedia palsu.' });
  });
});
