import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { muatEnvUji } from '../env-uji';

const KUNCI = [
  'DATABASE_URL',
  'DIRECT_URL',
  'STORAGE_BUCKET_PRIVATE',
  'STORAGE_BUCKET_PUBLIC',
  'AWS_ENDPOINT_URL_S3',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
] as const;
const TANPA_BERKAS = '__tidak-ada__/.env.test';
const PROD = 'postgresql://u:p@ep-holy-pine-bio6a5iz-pooler.c-2.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
const UJI = 'postgresql://u:p@ep-holy-pine-bio6a5iz-pooler.c-2.ap-southeast-1.aws.neon.tech/hmif_uji?sslmode=require';

describe('muatEnvUji — test DB/storage tidak pernah menulis ke produksi', () => {
  let simpan: Record<string, string | undefined>;
  beforeEach(() => {
    simpan = Object.fromEntries(KUNCI.map((k) => [k, process.env[k]]));
    for (const k of KUNCI) delete process.env[k];
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    for (const k of KUNCI) {
      if (simpan[k] === undefined) delete process.env[k];
      else process.env[k] = simpan[k];
    }
    vi.restoreAllMocks();
  });

  const s3 = (privat?: string, publik?: string) => {
    process.env.AWS_ENDPOINT_URL_S3 = 'https://s3.example';
    process.env.AWS_ACCESS_KEY_ID = 'x';
    process.env.AWS_SECRET_ACCESS_KEY = 'y';
    if (privat) process.env.STORAGE_BUCKET_PRIVATE = privat;
    if (publik) process.env.STORAGE_BUCKET_PUBLIC = publik;
  };

  it('membuang URL database produksi sehingga test DB dilewati', () => {
    process.env.DATABASE_URL = PROD;
    process.env.DIRECT_URL = UJI;
    muatEnvUji(TANPA_BERKAS);
    expect(process.env.DATABASE_URL).toBeUndefined();
    expect(process.env.DIRECT_URL).toBeUndefined();
  });

  it('mempertahankan database uji', () => {
    process.env.DATABASE_URL = UJI;
    muatEnvUji(TANPA_BERKAS);
    expect(process.env.DATABASE_URL).toBe(UJI);
  });

  it('membuang kredensial S3 bila bucket kosong (adapter jatuh ke bucket produksi)', () => {
    s3();
    muatEnvUji(TANPA_BERKAS);
    expect(process.env.AWS_ACCESS_KEY_ID).toBeUndefined();
  });

  it('membuang kredensial S3 bila salah satu bucket adalah bucket produksi', () => {
    s3('hmif-uji-private', 'hmif-public');
    muatEnvUji(TANPA_BERKAS);
    expect(process.env.AWS_SECRET_ACCESS_KEY).toBeUndefined();
  });

  it('mempertahankan kredensial S3 untuk bucket uji', () => {
    s3('hmif-uji-private', 'hmif-uji-public');
    muatEnvUji(TANPA_BERKAS);
    expect(process.env.AWS_ACCESS_KEY_ID).toBe('x');
  });
});
