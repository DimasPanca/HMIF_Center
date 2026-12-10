/** Klien Business Discovery (ADR-085). Jawaban tiruan berbentuk jawaban Graph API asli; bukan bukti integrasi. */
import { createHmac } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  ambilHalaman,
  buktiRahasia,
  fieldsDiscovery,
  golongGalat,
  kodeDariPermalink,
  periksaToken,
  uraiPakai,
} from '../graph';
import { konfigIg } from '../konfig';

const TOKEN = 'EAAtokenRahasia123';
const SECRET = 'appsecretRahasia';
const K = konfigIg({
  INSTAGRAM_ACCESS_TOKEN: TOKEN,
  INSTAGRAM_BUSINESS_ACCOUNT_ID: '17841413248416938',
  META_APP_ID: '111',
  META_APP_SECRET: SECRET,
});
const tidur = async () => undefined;

const JAWABAN = {
  business_discovery: {
    username: 'infolomba',
    media_count: 9000,
    media: {
      data: [
        { id: '1', caption: 'Lomba A', media_type: 'IMAGE', media_url: 'https://cdn/a.jpg', permalink: 'https://www.instagram.com/p/AAA111/', timestamp: '2026-12-09T03:00:00+0000' },
        {
          id: '2', caption: 'Lomba B', media_type: 'CAROUSEL_ALBUM', permalink: 'https://www.instagram.com/p/BBB222/', timestamp: '2026-12-08T03:00:00+0000',
          children: { data: [{ media_type: 'IMAGE', media_url: 'https://cdn/b1.jpg' }, { media_type: 'VIDEO', media_url: 'https://cdn/b2.mp4' }, { media_type: 'IMAGE', media_url: 'https://cdn/b3.jpg' }] },
        },
        { id: '3', media_type: 'VIDEO', permalink: 'https://www.instagram.com/reel/CCC333/', timestamp: '2026-12-07T03:00:00+0000' },
      ],
      paging: { cursors: { before: 'X', after: 'KURSOR2' } },
    },
  },
  id: '17841413248416938',
};

const jawab = (body: unknown, status = 200, header: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...header } });

describe('bagian murni', () => {
  it('appsecret_proof = HMAC-SHA256(token, secret)', () => {
    expect(buktiRahasia('abc', 'rahasia')).toBe(createHmac('sha256', 'rahasia').update('abc').digest('hex'));
  });

  it('fields Business Discovery dengan dan tanpa kursor', () => {
    const f = '{id,caption,media_type,media_url,permalink,timestamp,children{media_type,media_url}}';
    expect(fieldsDiscovery('infolomba', 25)).toBe(`business_discovery.username(infolomba){username,media_count,media.limit(25)${f}}`);
    expect(fieldsDiscovery('infolomba', 25, 'K2')).toBe(`business_discovery.username(infolomba){username,media_count,media.after(K2).limit(25)${f}}`);
  });

  it('kode dari permalink /p/, /reel/, /tv/', () => {
    expect(kodeDariPermalink('https://www.instagram.com/p/AAA111/')).toBe('AAA111');
    expect(kodeDariPermalink('https://www.instagram.com/reel/C-c_3/')).toBe('C-c_3');
    expect(kodeDariPermalink('https://www.instagram.com/tv/TV1/')).toBe('TV1');
    expect(kodeDariPermalink('https://contoh.id/p/X/')).toBeNull();
  });

  it('pemakaian = nilai tertinggi dari X-App-Usage dan BUC', () => {
    expect(uraiPakai(new Headers({ 'x-app-usage': '{"call_count":85,"total_cputime":10,"total_time":12}' })).persen).toBe(85);
    const buc = uraiPakai(new Headers({ 'x-business-use-case-usage': '{"123":[{"type":"instagram","call_count":20,"total_cputime":40,"total_time":5,"estimated_time_to_regain_access":15}]}' }));
    expect(buc).toMatchObject({ persen: 40, pulihMenit: 15 });
    expect(uraiPakai(new Headers()).persen).toBe(0);
    expect(uraiPakai(new Headers({ 'x-app-usage': 'bukan json' })).persen).toBe(0);
  });

  it('golongan galat Meta', () => {
    for (const c of [4, 17, 32, 613, 80001, 80002]) expect(golongGalat(c)).toBe('BATAS');
    expect(golongGalat(190)).toBe('TOKEN');
    expect(golongGalat(100)).toBe('AKUN');
    expect(golongGalat(110)).toBe('AKUN');
    expect(golongGalat(2)).toBe('SEMENTARA');
    expect(golongGalat(10)).toBe('LAIN');
  });
});

describe('ambilHalaman', () => {
  it('mengurai postingan, gambar, dan kursor; URL memuat appsecret_proof', async () => {
    const f = vi.fn<(u: string) => Promise<Response>>(async () => jawab(JAWABAN, 200, { 'x-app-usage': '{"call_count":3,"total_cputime":1,"total_time":2}' }));
    const r = await ambilHalaman(K, 'infolomba', 25, undefined, { ambil: f as unknown as typeof fetch, tidur });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.setelah).toBe('KURSOR2');
    expect(r.pakai.persen).toBe(3);
    expect(r.pos).toEqual([
      { mediaId: '1', kode: 'AAA111', permalink: 'https://www.instagram.com/p/AAA111/', waktu: '2026-12-09T03:00:00.000Z', caption: 'Lomba A', jenis: 'IMAGE', gambar: ['https://cdn/a.jpg'] },
      { mediaId: '2', kode: 'BBB222', permalink: 'https://www.instagram.com/p/BBB222/', waktu: '2026-12-08T03:00:00.000Z', caption: 'Lomba B', jenis: 'CAROUSEL_ALBUM', gambar: ['https://cdn/b1.jpg', 'https://cdn/b3.jpg'] },
      { mediaId: '3', kode: 'CCC333', permalink: 'https://www.instagram.com/reel/CCC333/', waktu: '2026-12-07T03:00:00.000Z', caption: '', jenis: 'VIDEO', gambar: [] },
    ]);
    const url = new URL(String(f.mock.calls[0]![0]));
    expect(url.pathname).toBe('/v27.0/17841413248416938');
    expect(url.searchParams.get('appsecret_proof')).toBe(buktiRahasia(TOKEN, SECRET));
    expect(url.searchParams.get('access_token')).toBe(TOKEN);
  });

  it('tanpa app secret: tanpa appsecret_proof', async () => {
    const f = vi.fn(async () => jawab(JAWABAN));
    await ambilHalaman({ ...K, appSecret: null }, 'infolomba', 25, undefined, { ambil: f as unknown as typeof fetch, tidur });
    expect(new URL(String((f.mock.calls[0] as unknown[])[0])).searchParams.has('appsecret_proof')).toBe(false);
  });

  it('pembatasan Meta: tidak dicoba ulang', async () => {
    const f = vi.fn(async () => jawab({ error: { code: 4, message: 'Application request limit reached' } }, 400));
    const r = await ambilHalaman(K, 'infolomba', 25, undefined, { ambil: f as unknown as typeof fetch, tidur });
    expect(r).toMatchObject({ ok: false, golongan: 'BATAS' });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('5xx lalu 200: dicoba ulang sekali', async () => {
    const f = vi.fn().mockResolvedValueOnce(jawab({}, 500)).mockResolvedValueOnce(jawab(JAWABAN));
    const r = await ambilHalaman(K, 'infolomba', 25, undefined, { ambil: f as unknown as typeof fetch, tidur });
    expect(r.ok).toBe(true);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('jaringan gagal dua kali: galat SEMENTARA', async () => {
    const f = vi.fn(async () => { throw new TypeError('fetch failed'); });
    const r = await ambilHalaman(K, 'infolomba', 25, undefined, { ambil: f as unknown as typeof fetch, tidur });
    expect(r).toMatchObject({ ok: false, golongan: 'SEMENTARA' });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('galat token tidak membocorkan token atau secret', async () => {
    const f = vi.fn(async () => jawab({ error: { code: 190, error_subcode: 463, message: `Token ${TOKEN} expired; proof ${buktiRahasia(TOKEN, SECRET)} ${SECRET}` } }, 400));
    const r = await ambilHalaman(K, 'infolomba', 25, undefined, { ambil: f as unknown as typeof fetch, tidur });
    expect(r).toMatchObject({ ok: false, golongan: 'TOKEN' });
    if (r.ok) return;
    expect(r.pesan).not.toContain(TOKEN);
    expect(r.pesan).not.toContain(SECRET);
    expect(r.pesan).not.toContain(buktiRahasia(TOKEN, SECRET));
  });

  it('akun bukan Business: golongan AKUN', async () => {
    const f = vi.fn(async () => jawab({ error: { code: 110, message: 'Invalid user id' } }, 400));
    const r = await ambilHalaman(K, 'pribadi', 25, undefined, { ambil: f as unknown as typeof fetch, tidur });
    expect(r).toMatchObject({ ok: false, golongan: 'AKUN' });
  });
});

describe('periksaToken', () => {
  it('null tanpa app id/secret', async () => {
    expect(await periksaToken({ ...K, appSecret: null })).toBeNull();
  });

  it('token aplikasi = appId|secret; expires_at 0 = tak kedaluwarsa', async () => {
    const f = vi.fn(async () => jawab({ data: { is_valid: true, expires_at: 0, data_access_expires_at: 1798761600 } }));
    const r = await periksaToken(K, { ambil: f as unknown as typeof fetch });
    expect(r).toEqual({ sah: true, abadi: true, berlakuSampai: null, aksesDataSampai: new Date(1798761600 * 1000), galat: null });
    const url = new URL(String((f.mock.calls[0] as unknown[])[0]));
    expect(url.pathname).toBe('/v27.0/debug_token');
    expect(url.searchParams.get('access_token')).toBe(`111|${SECRET}`);
  });

  it('jaringan gagal atau Meta 5xx: null (belum diperiksa), bukan token rusak (review M-1)', async () => {
    const putus = vi.fn(async () => { throw new TypeError('fetch failed'); });
    expect(await periksaToken(K, { ambil: putus as unknown as typeof fetch })).toBeNull();
    const galat5xx = vi.fn(async () => new Response('Service Unavailable', { status: 503 }));
    expect(await periksaToken(K, { ambil: galat5xx as unknown as typeof fetch })).toBeNull();
  });

  it('token tidak sah dengan pesan galat yang disamarkan', async () => {
    const f = vi.fn(async () => jawab({ data: { is_valid: false, expires_at: 1700000000, error: { message: `Session for ${TOKEN} has expired` } } }));
    const r = await periksaToken(K, { ambil: f as unknown as typeof fetch });
    expect(r).toMatchObject({ sah: false, abadi: false, berlakuSampai: new Date(1700000000 * 1000) });
    expect(r?.galat).not.toContain(TOKEN);
  });
});
