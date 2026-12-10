/**
 * Rapat Daring (ADR-084) — aksi rapat terhadap DB uji: chat, reaksi, hak host, lobi, tangan, voting, transkrip.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { nomorTangan } from '../aturan';
import type { KeadaanRapat } from '../skema';
import { muatEnvUji } from '@/lib/testing/env-uji';

import { bereskan, jalan, konteksUji, type Perlengkapan, pengurus, siapkan } from './perlengkapan-db';

muatEnvUji();
const adaDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!adaDb)('aksi rapat daring', () => {
  let p: Perlengkapan;
  let kode = '';
  beforeAll(async () => {
    p = await siapkan('Uji Aksi', 3, [0, 1, 2]);
    const s = await import('../service');
    const b = await jalan((tx) => s.buatRapat(tx, konteksUji(p, 0), { judul: 'Rapat Aksi' }));
    if (!b.ok) throw new Error(b.pesan);
    kode = b.nilai.kode;
    p.kode.push(kode);
    for (const i of [0, 1, 2]) await jalan((tx) => s.masukPengurus(tx, konteksUji(p, i), kode));
  }, 90_000);
  afterAll(async () => bereskan(p), 60_000);
  // Peserta sungguhan mengecek berkala; tanpa ini, DB uji yang lambat membuat peserta fixture melewati batas 25 detik
  // dan ditandai KELUAR oleh `keadaan` milik peserta lain.
  beforeEach(async () => {
    await jalan((tx) => tx.$executeRaw`
      UPDATE rapat_peserta SET terakhir_aktif = now()
      WHERE status = 'MASUK' AND rapat_id = (SELECT id FROM rapat WHERE kode = ${kode})`);
  }, 60_000);

  const aksi = async (i: number, input: unknown) => {
    const s = await import('../service');
    return jalan((tx) => s.aksi(tx, pengurus(konteksUji(p, i)), kode, input));
  };
  const keadaan = async (i: number) => {
    const s = await import('../service');
    const k = await jalan((tx) => s.keadaan(tx, pengurus(konteksUji(p, i)), kode, null, false));
    if (!k.ok) throw new Error(k.pesan);
    return k.nilai;
  };

  it('chat terlihat peserta lain; reaksi di luar daftar ditolak', async () => {
    expect((await aksi(1, { jenis: 'chat', teks: 'halo semua' })).ok).toBe(true);
    const k = await keadaan(2);
    expect(k.pesan.some((m) => m.jenis === 'CHAT' && m.isi === 'halo semua' && m.nama === 'Uji Aksi 2')).toBe(true);
    expect(await aksi(1, { jenis: 'reaksi', emoji: '💩' })).toMatchObject({ ok: false, kode: 'VALIDASI_GAGAL' });
  }, 60_000);

  it('peserta biasa tidak bisa aksi host; COHOST tidak bisa mengakhiri', async () => {
    const s = await import('../service');
    const g = await jalan((tx) => s.gabungTamu(tx, kode, { nama: 'Tamu Aksi' }));
    if (!g.ok) throw new Error(g.pesan);
    expect(await aksi(1, { jenis: 'izinkan', peserta_id: g.nilai.peserta_id })).toMatchObject({ ok: false, kode: 'DILARANG' });
    const k = await keadaan(0);
    const p1 = k.peserta!.find((x) => x.nama === 'Uji Aksi 2')!;
    expect((await aksi(0, { jenis: 'cohost', peserta_id: p1.id, nilai: true })).ok).toBe(true);
    expect(await aksi(1, { jenis: 'akhiri' })).toMatchObject({ ok: false, kode: 'DILARANG' });
    expect((await aksi(0, { jenis: 'cohost', peserta_id: p1.id, nilai: false })).ok).toBe(true);
  }, 60_000);

  it('izinkan dua kali aman; tolak setelah izinkan tidak mengubah; keluarkan mencabut token tamu', async () => {
    const s = await import('../service');
    const g = await jalan((tx) => s.gabungTamu(tx, kode, { nama: 'Tamu Lobi' }));
    if (!g.ok) throw new Error(g.pesan);
    const id = g.nilai.peserta_id;
    expect((await aksi(0, { jenis: 'izinkan', peserta_id: id })).ok).toBe(true);
    expect((await aksi(0, { jenis: 'izinkan', peserta_id: id })).ok).toBe(true);
    await aksi(0, { jenis: 'tolak', peserta_id: id });
    const k = await keadaan(0);
    expect(k.peserta!.find((x) => x.id === id)?.status).toBe('MASUK');
    expect((await aksi(0, { jenis: 'keluarkan', peserta_id: id })).ok).toBe(true);
    expect(await jalan((tx) => s.pemanggilTamu(tx, kode, g.nilai.token))).toBeNull();
  }, 60_000);

  it('antrean tangan mengikuti urutan angkat', async () => {
    await aksi(1, { jenis: 'tangan', naik: true });
    await new Promise((r) => setTimeout(r, 30));
    await aksi(2, { jenis: 'tangan', naik: true });
    const k = await keadaan(0);
    const id = (n: string) => k.peserta!.find((x) => x.nama === n)!.id;
    expect(nomorTangan(k.peserta!, id('Uji Aksi 2'))).toBe(1);
    expect(nomorTangan(k.peserta!, id('Uji Aksi 3'))).toBe(2);
    await aksi(1, { jenis: 'tangan', naik: false });
    expect(nomorTangan((await keadaan(0)).peserta!, id('Uji Aksi 3'))).toBe(1);
  }, 60_000);

  it('pilihan tamu terlihat oleh host yang mengecek dengan kursor', async () => {
    const s = await import('../service');
    const g = await jalan((tx) => s.gabungTamu(tx, kode, { nama: 'Tamu Pemilih' }));
    if (!g.ok) throw new Error(g.pesan);
    await aksi(0, { jenis: 'izinkan', peserta_id: g.nilai.peserta_id });
    const tamu = (await jalan((tx) => s.pemanggilTamu(tx, kode, g.nilai.token)))!;
    const buat = await aksi(0, { jenis: 'voting_buat', pertanyaan: 'Tamu ikut?', opsi: ['Ya', 'Tidak'] });
    if (!buat.ok) throw new Error(buat.pesan);
    const v = buat.nilai.voting!.at(-1)!;
    const pilih = await jalan((tx) => s.aksi(tx, tamu, kode, { jenis: 'voting_pilih', voting_id: v.id, opsi: 0 }));
    expect(pilih).toMatchObject({ ok: true });
    const k = await jalan((tx) => s.keadaan(tx, pengurus(konteksUji(p, 0)), kode, buat.nilai.kursor, false));
    expect(k.ok && k.nilai.voting?.find((x) => x.id === v.id)?.jumlah).toEqual([1, 0]);
  }, 60_000);

  it('voting: pilih, ganti pilihan, tutup', async () => {
    const buat = await aksi(0, { jenis: 'voting_buat', pertanyaan: 'Setuju?', opsi: ['Ya', 'Tidak', 'Abstain'] });
    expect(buat.ok).toBe(true);
    const v = (buat as { ok: true; nilai: KeadaanRapat }).nilai.voting!.at(-1)!;
    await aksi(1, { jenis: 'voting_pilih', voting_id: v.id, opsi: 0 });
    await aksi(2, { jenis: 'voting_pilih', voting_id: v.id, opsi: 0 });
    await aksi(2, { jenis: 'voting_pilih', voting_id: v.id, opsi: 1 });
    const k = await keadaan(2);
    const hasil = k.voting!.find((x) => x.id === v.id)!;
    expect(hasil.jumlah).toEqual([1, 1, 0]);
    expect(hasil.pilihan_saya).toBe(1);
    expect(await aksi(1, { jenis: 'voting_pilih', voting_id: v.id, opsi: 9 })).toMatchObject({ ok: false, kode: 'VALIDASI_GAGAL' });
    expect((await aksi(0, { jenis: 'voting_tutup', voting_id: v.id })).ok).toBe(true);
    expect(await aksi(1, { jenis: 'voting_pilih', voting_id: v.id, opsi: 1 })).toMatchObject({ ok: false, kode: 'DILARANG' });
  }, 60_000);

  it('transkrip hanya disimpan saat pencatatan menyala; penanda tak didukung tampil di peserta', async () => {
    const s = await import('../service');
    const potongan = { potongan: [{ teks: 'kita mulai rapat', mulai_pada: new Date().toISOString() }] };
    const mati = await jalan((tx) => s.tambahTranskrip(tx, pengurus(konteksUji(p, 1)), kode, potongan));
    expect(mati).toEqual({ ok: true, nilai: { disimpan: 0 } });
    expect((await aksi(1, { jenis: 'catat', nyala: true })).ok).toBe(false);
    expect((await aksi(0, { jenis: 'catat', nyala: true })).ok).toBe(true);
    const nyala = await jalan((tx) => s.tambahTranskrip(tx, pengurus(konteksUji(p, 1)), kode, potongan));
    expect(nyala).toEqual({ ok: true, nilai: { disimpan: 1 } });
    await aksi(2, { jenis: 'catat_tak_didukung' });
    const k = await keadaan(0);
    expect(k.rapat.catat).toBe(true);
    expect(k.peserta!.find((x) => x.nama === 'Uji Aksi 3')?.catat_didukung).toBe(false);
  }, 60_000);

  it('trek hanya boleh diumumkan untuk sesi SFU yang dibuat server untuk peserta itu', async () => {
    const s = await import('../service');
    const id = (await keadaan(0)).peserta!.find((x) => x.nama === 'Uji Aksi 3')!.id;
    await jalan((tx) => s.setelSesiSfu(tx, id, 'sesi-asli-3'));
    const trek = [{ nama: 'audio', jenis: 'audio' as const }];

    const palsu = await aksi(2, { jenis: 'trek', sesi_sfu: 'sesi-orang-lain', trek });
    expect(palsu.ok).toBe(false);
    if (!palsu.ok) expect(palsu.kode).toBe('VALIDASI_GAGAL');
    const [baris] = await jalan((tx) => tx.$queryRaw<{ sesi_sfu: string | null }[]>`
      SELECT sesi_sfu FROM rapat_peserta WHERE id = ${id}::uuid`);
    expect(baris!.sesi_sfu).toBe('sesi-asli-3');

    expect((await aksi(2, { jenis: 'trek', sesi_sfu: 'sesi-asli-3', trek })).ok).toBe(true);
    expect((await keadaan(0)).peserta!.find((x) => x.id === id)!.trek).toEqual(trek);
  }, 60_000);

  it('bisukan mematikan mic & memberi cap waktu; keluar menandai KELUAR', async () => {
    await aksi(1, { jenis: 'perangkat', mic: true, kamera: false, layar: false });
    const id = (await keadaan(0)).peserta!.find((x) => x.nama === 'Uji Aksi 2')!.id;
    await aksi(0, { jenis: 'bisukan', peserta_id: id });
    const t = (await keadaan(0)).peserta!.find((x) => x.id === id)!;
    expect(t.mic).toBe(false);
    expect(t.dibisukan_pada).not.toBeNull();
    expect((await aksi(1, { jenis: 'keluar' })).ok).toBe(true);
    expect((await keadaan(0)).peserta!.find((x) => x.id === id)).toBeUndefined();
  }, 60_000);
});
