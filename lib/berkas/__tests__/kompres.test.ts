// @vitest-environment node
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { kompresBerkas, MAKS_GAMBAR_BYTE } from '../kompres';

/** Gambar derau acak (sulit dikompres) supaya batas ukuran benar-benar teruji. */
async function gambarDerau(lebar: number, tinggi: number, format: 'png' | 'jpeg'): Promise<Buffer> {
  const piksel = Buffer.alloc(lebar * tinggi * 3);
  for (let i = 0; i < piksel.length; i++) piksel[i] = (i * 2654435761) >>> 24;
  const s = sharp(piksel, { raw: { width: lebar, height: tinggi, channels: 3 } });
  return format === 'png' ? s.png().toBuffer() : s.jpeg({ quality: 98 }).toBuffer();
}

const pdf = (ukuran: number) => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(ukuran, 0x20), Buffer.from('\n%%EOF')]);

describe('kompresBerkas', () => {
  it('gambar besar → JPEG ≤ 400 KB dengan sisi terpanjang ≤ 1600 px', async () => {
    const h = await kompresBerkas(await gambarDerau(2400, 1800, 'png'));
    expect(h.ok).toBe(true);
    if (!h.ok) return;
    expect(h.mime).toBe('image/jpeg');
    expect(h.isi.length).toBeLessThanOrEqual(MAKS_GAMBAR_BYTE);
    const meta = await sharp(h.isi).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1600);
  }, 30_000);

  it('PDF kecil disimpan apa adanya; PDF > 1 MB ditolak; foto penyerahan tidak boleh PDF', async () => {
    const kecil = await kompresBerkas(pdf(10_000));
    expect(kecil.ok && kecil.ekstensi).toBe('pdf');
    expect((await kompresBerkas(pdf(1_200_000))).ok).toBe(false);
    expect((await kompresBerkas(pdf(10_000), false)).ok).toBe(false);
  });

  it('bukan gambar/PDF dan berkas kosong ditolak', async () => {
    expect((await kompresBerkas(Buffer.from('bukan gambar sama sekali'))).ok).toBe(false);
    expect((await kompresBerkas(Buffer.alloc(0))).ok).toBe(false);
  });
});
