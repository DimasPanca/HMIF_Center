/**
 * Hasil rapat & pembersihan data lama (ADR-084). Hanya untuk hmif_uji: `npm run uji -- npx vitest run lib/rapat`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { muatEnvUji } from '@/lib/testing/env-uji';

import { bereskan, jalan, konteksUji, siapkan, type Perlengkapan } from './perlengkapan-db';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!adaDb)('hasil rapat daring', () => {
  let p: Perlengkapan;
  let kode = '';
  beforeAll(async () => {
    p = await siapkan('Uji Hasil', 2, [0, 1]);
    const s = await import('../service');
    const b = await jalan((tx) => s.buatRapat(tx, konteksUji(p, 0), { judul: 'Rapat Hasil' }));
    if (!b.ok) throw new Error(b.pesan);
    kode = b.nilai.kode;
    p.kode.push(kode);
    await jalan((tx) => s.masukPengurus(tx, konteksUji(p, 0), kode));
    const g = await jalan((tx) => s.gabungTamu(tx, kode, { nama: 'Pak Tamu' }));
    if (!g.ok) throw new Error(g.pesan);
    await jalan((tx) => s.aksi(tx, { jenis: 'PENGURUS', konteks: konteksUji(p, 0) }, kode, { jenis: 'izinkan', peserta_id: g.nilai.peserta_id }));
    await jalan((tx) => s.aksi(tx, { jenis: 'PENGURUS', konteks: konteksUji(p, 0) }, kode, { jenis: 'catat', nyala: true }));
    await jalan((tx) =>
      s.tambahTranskrip(tx, { jenis: 'PENGURUS', konteks: konteksUji(p, 0) }, kode, {
        potongan: [{ teks: 'Kita sepakat acara tanggal dua puluh.', mulai_pada: new Date().toISOString() }],
      }),
    );
    await jalan((tx) => s.aksi(tx, { jenis: 'PENGURUS', konteks: konteksUji(p, 0) }, kode, { jenis: 'akhiri' }));
  }, 120_000);
  afterAll(async () => bereskan(p), 60_000);

  it('pengurus yang tidak hadir dan tidak boleh menulis notulensi → DILARANG', async () => {
    const s = await import('../service');
    expect(await jalan((tx) => s.hasilRapat(tx, konteksUji(p, 1), kode))).toMatchObject({ ok: false, kode: 'DILARANG' });
  }, 60_000);

  it('Sekum (boleh menulis notulensi) boleh melihat walau tidak hadir', async () => {
    const s = await import('../service');
    const h = await jalan((tx) => s.hasilRapat(tx, konteksUji(p, 1, ['SEKUM']), kode));
    expect(h.ok).toBe(true);
  }, 60_000);

  it('host melihat kehadiran, tamu, transkrip, dan rapat yang selesai', async () => {
    const s = await import('../service');
    const h = await jalan((tx) => s.hasilRapat(tx, konteksUji(p, 0), kode));
    expect(h.ok).toBe(true);
    if (!h.ok) return;
    expect(h.nilai.rapat).toMatchObject({ kode, judul: 'Rapat Hasil', status: 'SELESAI', pernah_catat: true });
    expect(h.nilai.kehadiran.map((k) => k.user_id)).toEqual([p.pengguna[0]!.id]);
    expect(h.nilai.tamu).toEqual(['Pak Tamu']);
    expect(h.nilai.transkrip).toEqual([
      { nama: 'Uji Hasil 1', teks: 'Kita sepakat acara tanggal dua puluh.', waktu: expect.any(String) },
    ]);
    expect(h.nilai.ringkasan).toBeNull();

    await jalan((tx) =>
      s.simpanRingkasan(tx, kode, { ringkasan: 'R', keputusan: ['K'], action_items: [] }, 'tiruan'),
    );
    const h2 = await jalan((tx) => s.hasilRapat(tx, konteksUji(p, 0), kode));
    expect(h2.ok && h2.nilai.ringkasan).toEqual({ ringkasan: 'R', keputusan: ['K'], action_items: [] });
  }, 60_000);

  it('bersihkanRapatLama menghapus transkrip & pesan rapat selesai >30 hari, menyisakan yang 29 hari', async () => {
    const s = await import('../service');
    const kodeLama = await (async () => {
      const b = await jalan((tx) => s.buatRapat(tx, konteksUji(p, 0), { judul: 'Rapat Lama' }));
      if (!b.ok) throw new Error(b.pesan);
      p.kode.push(b.nilai.kode);
      return b.nilai.kode;
    })();
    const isiTranskrip = (k: string, hari: number) =>
      jalan(async (tx) => {
        await tx.$executeRaw`UPDATE rapat SET status = 'SELESAI', selesai_pada = now() - make_interval(days => ${hari}) WHERE kode = ${k}`;
        await tx.$executeRaw`INSERT INTO rapat_transkrip (rapat_id, teks, mulai_pada) SELECT id, 'lama', now() FROM rapat WHERE kode = ${k}`;
      });
    await isiTranskrip(kodeLama, 31);
    await isiTranskrip(kode, 29);
    expect(await jalan((tx) => s.bersihkanRapatLama(tx))).toBeGreaterThanOrEqual(1);
    const hitung = (k: string) =>
      jalan(async (tx) => {
        const [r] = await tx.$queryRaw<{ t: number; m: number }[]>`
          SELECT (SELECT count(*)::int FROM rapat_transkrip t WHERE t.rapat_id = r.id) AS t,
                 (SELECT count(*)::int FROM rapat_pesan m WHERE m.rapat_id = r.id) AS m
          FROM rapat r WHERE r.kode = ${k}`;
        return r!;
      });
    expect(await hitung(kodeLama)).toEqual({ t: 0, m: 0 });
    expect((await hitung(kode)).t).toBeGreaterThan(0);
  }, 60_000);
});
