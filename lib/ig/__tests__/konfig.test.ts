import { describe, expect, it } from 'vitest';

import { igSiap, jadwalBerikutnya, konfigIg } from '../konfig';

describe('konfigIg', () => {
  it('bawaan saat env kosong', () => {
    expect(konfigIg({})).toEqual({
      versi: 'v27.0', igId: null, token: null, appId: null, appSecret: null,
      maksAkun: 10, posPertama: 100, posBerkala: 25, maksAi: 90, paralel: 3, detikCron: 150, detikTombol: 240,
      ambangKeyakinan: 0.7, ambangKuota: 80, jadwal: '0 1 * * *',
    });
  });

  it('nilai sah dipakai, nilai liar kembali ke bawaan', () => {
    expect(konfigIg({ IG_MAKS_AI_PER_JALAN: '50' }).maksAi).toBe(50);
    for (const v of ['0', '999', 'abc', '']) expect(konfigIg({ IG_MAKS_AI_PER_JALAN: v }).maksAi).toBe(90);
    expect(konfigIg({ IG_AMBANG_KEYAKINAN: '0.5' }).ambangKeyakinan).toBe(0.5);
    expect(konfigIg({ IG_AMBANG_KEYAKINAN: '2' }).ambangKeyakinan).toBe(0.7);
    expect(konfigIg({ IG_MAKS_DETIK_CRON: '400' }).detikCron).toBe(150);
    expect(konfigIg({ META_GRAPH_API_VERSION: 'v28.0' }).versi).toBe('v28.0');
    expect(konfigIg({ META_GRAPH_API_VERSION: '28' }).versi).toBe('v27.0');
  });

  it('siap hanya bila token dan ID akun ada', () => {
    expect(igSiap(konfigIg({ INSTAGRAM_ACCESS_TOKEN: 't' }))).toBe(false);
    expect(igSiap(konfigIg({ INSTAGRAM_ACCESS_TOKEN: 't', INSTAGRAM_BUSINESS_ACCOUNT_ID: '17841413248416938' }))).toBe(true);
    expect(konfigIg({ INSTAGRAM_BUSINESS_ACCOUNT_ID: 'abc' }).igId).toBeNull();
  });
});

describe('jadwalBerikutnya', () => {
  it('bentuk harian m h * * * (UTC)', () => {
    expect(jadwalBerikutnya('0 1 * * *', new Date('2026-12-10T02:00:00Z'))?.toISOString()).toBe('2026-12-11T01:00:00.000Z');
    expect(jadwalBerikutnya('0 1 * * *', new Date('2026-12-10T00:30:00Z'))?.toISOString()).toBe('2026-12-10T01:00:00.000Z');
  });
  it('bentuk lain tidak didukung', () => {
    expect(jadwalBerikutnya('*/5 * * * *', new Date())).toBeNull();
    expect(jadwalBerikutnya('ngawur', new Date())).toBeNull();
  });
});
