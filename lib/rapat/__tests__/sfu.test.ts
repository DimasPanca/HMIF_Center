import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { panggilSfu, serverIce, sesiRemoteSah, sfuPalsu, sfuSiap } from '../sfu';

type Panggilan = { url: string; init: RequestInit };

function ambilTiruan(status: number, badan: unknown) {
  const panggilan: Panggilan[] = [];
  const ambil = (async (url: string | URL | Request, init?: RequestInit) => {
    panggilan.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(badan), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { ambil, panggilan };
}

const ENV = ['CF_REALTIME_APP_ID', 'CF_REALTIME_APP_TOKEN', 'CF_TURN_KEY_ID', 'CF_TURN_KEY_TOKEN', 'RAPAT_SFU', 'NODE_ENV'];
let simpan: Record<string, string | undefined> = {};

beforeEach(() => {
  simpan = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  for (const k of ENV) delete process.env[k];
  process.env.CF_REALTIME_APP_ID = 'app-uji';
  process.env.CF_REALTIME_APP_TOKEN = 'token-uji';
  vi.stubEnv('NODE_ENV', 'test');
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const k of ENV) {
    if (simpan[k] === undefined) delete process.env[k];
    else process.env[k] = simpan[k];
  }
});

describe('panggilSfu', () => {
  it('sesi baru memanggil /sessions/new dengan token aplikasi', async () => {
    const { ambil, panggilan } = ambilTiruan(201, { sessionId: 's1' });
    const h = await panggilSfu(null, { op: 'sesi' }, ambil);
    expect(h).toEqual({ ok: true, data: { sessionId: 's1' } });
    expect(panggilan[0]!.url).toBe('https://rtc.live.cloudflare.com/v1/apps/app-uji/sessions/new');
    expect(panggilan[0]!.init.method).toBe('POST');
    expect(new Headers(panggilan[0]!.init.headers).get('authorization')).toBe('Bearer token-uji');
  });

  it('trek remote memetakan rid ke simulcast.preferredRid', async () => {
    const { ambil, panggilan } = ambilTiruan(200, { tracks: [] });
    await panggilSfu('s1', { op: 'trek', trek: [{ lokasi: 'remote', sesi: 's2', nama: 'video', rid: 'l' }] }, ambil);
    expect(panggilan[0]!.url).toBe('https://rtc.live.cloudflare.com/v1/apps/app-uji/sessions/s1/tracks/new');
    expect(JSON.parse(String(panggilan[0]!.init.body))).toEqual({
      tracks: [{ location: 'remote', sessionId: 's2', trackName: 'video', simulcast: { preferredRid: 'l' } }],
    });
  });

  it('trek lokal mengirim offer dan mid', async () => {
    const { ambil, panggilan } = ambilTiruan(200, { tracks: [] });
    await panggilSfu('s1', { op: 'trek', sdp: 'v=0', trek: [{ lokasi: 'lokal', mid: '0', nama: 'audio' }] }, ambil);
    expect(JSON.parse(String(panggilan[0]!.init.body))).toEqual({
      sessionDescription: { type: 'offer', sdp: 'v=0' },
      tracks: [{ location: 'local', mid: '0', trackName: 'audio' }],
    });
  });

  it('renegosiasi & tutup memakai PUT', async () => {
    const { ambil, panggilan } = ambilTiruan(200, {});
    await panggilSfu('s1', { op: 'renegosiasi', sdp: 'v=0' }, ambil);
    await panggilSfu('s1', { op: 'tutup', mid: ['1'] }, ambil);
    expect(panggilan.map((p) => [p.init.method, p.url.split('/sessions/s1')[1]])).toEqual([
      ['PUT', '/renegotiate'],
      ['PUT', '/tracks/close'],
    ]);
    expect(JSON.parse(String(panggilan[1]!.init.body))).toEqual({ tracks: [{ mid: '1' }], force: true });
  });

  it('galat Cloudflare menjadi 502; operasi sesi-terikat tanpa sesi ditolak', async () => {
    const { ambil } = ambilTiruan(500, { errorCode: 'x' });
    expect(await panggilSfu(null, { op: 'sesi' }, ambil)).toMatchObject({ ok: false, status: 502 });
    expect(await panggilSfu(null, { op: 'renegosiasi', sdp: 'v=0' }, ambil)).toMatchObject({ ok: false, status: 409 });
  });

  it('mode palsu tidak memanggil jaringan, dan tidak berlaku di produksi', async () => {
    process.env.RAPAT_SFU = 'palsu';
    const { ambil, panggilan } = ambilTiruan(200, {});
    expect(sfuPalsu()).toBe(true);
    const h = await panggilSfu(null, { op: 'sesi' }, ambil);
    expect(h.ok && (h.data as { palsu: boolean }).palsu).toBe(true);
    expect(panggilan).toHaveLength(0);
    vi.stubEnv('NODE_ENV', 'production');
    expect(sfuPalsu()).toBe(false);
  });
});

describe('sfuSiap & serverIce', () => {
  it('siap hanya bila App ID dan token ada', () => {
    expect(sfuSiap()).toBe(true);
    delete process.env.CF_REALTIME_APP_TOKEN;
    expect(sfuSiap()).toBe(false);
  });

  it('TURN gagal atau tidak disetel → STUN Cloudflare saja', async () => {
    const stun = [{ urls: 'stun:stun.cloudflare.com:3478' }];
    expect(await serverIce(ambilTiruan(200, {}).ambil)).toEqual(stun);
    process.env.CF_TURN_KEY_ID = 'k';
    process.env.CF_TURN_KEY_TOKEN = 't';
    expect(await serverIce(ambilTiruan(500, {}).ambil)).toEqual(stun);
    const ok = ambilTiruan(201, { iceServers: [{ urls: ['turn:turn.cloudflare.com:3478'], username: 'u', credential: 'c' }] });
    expect(await serverIce(ok.ambil)).toEqual([{ urls: ['turn:turn.cloudflare.com:3478'], username: 'u', credential: 'c' }]);
    expect(ok.panggilan[0]!.url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/k/credentials/generate-ice-servers');
  });
});

describe('sesiRemoteSah', () => {
  it('semua sesi yang diminta harus milik peserta rapat yang sama', () => {
    expect(sesiRemoteSah(['a'], ['a', 'b'])).toBe(true);
    expect(sesiRemoteSah(['a', 'c'], ['a', 'b'])).toBe(false);
    expect(sesiRemoteSah([], ['a'])).toBe(true);
  });
});
