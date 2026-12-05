/**
 * S3Adapter — storage S3-compatible (Neon Object Storage, ADR-078; juga cocok untuk Cloudflare R2/AWS S3).
 *
 * Env (dibaca saat method pertama dipanggil, bukan di constructor — alasan sama dengan adapter Supabase:
 * sekadar mengimpor modul tidak boleh menggagalkan `next build`):
 *   AWS_ENDPOINT_URL_S3, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
 *   STORAGE_BUCKET_PRIVATE (bawaan hmif-private), STORAGE_BUCKET_PUBLIC (bawaan hmif-public)
 *
 * Kedua bucket privat di sisi penyedia. "Publik" di HMIF berarti BOLEH disajikan tanpa sesi lewat rute
 * aplikasi `/api/berkas-publik/<key>` (hanya key ber-prefix publik di keys.ts), bukan bucket yang terbuka
 * ke internet. Bucket tetap dipilih dari BENTUK KEY (`bucketUntuk`), tanpa kecuali.
 *
 * Sumber: SYSTEM_DESIGN §12.1 · docs/ai/tasks/P1-fondasi.md T-044 · ADR-078
 */

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl as tandaiUrl } from '@aws-sdk/s3-request-presigner';

import { MAKS_DETIK_SIGNED_URL, SalahBucketError, type OpsiPut, type StorageAdapter, type StorageObject } from './adapter';
import { bucketUntuk, pastikanBucketCocok, type NamaBucket } from './keys';

if (typeof window !== 'undefined') {
  throw new Error('lib/storage/s3-adapter.ts memegang kunci rahasia dan server-only.');
}

function wajib(nama: string): string {
  const nilai = process.env[nama];
  if (!nilai) throw new Error(`Environment variable ${nama} belum diisi. Jalankan: npm run check:env`);
  return nilai;
}

const tidakAda = (e: unknown) =>
  e instanceof S3ServiceException && (e.name === 'NoSuchKey' || e.name === 'NotFound' || e.$metadata?.httpStatusCode === 404);

export class S3Adapter implements StorageAdapter {
  private readonly disuntik: S3Client | undefined;
  private siap: { klien: S3Client; bucket: Record<NamaBucket, string> } | null = null;

  constructor(klien?: S3Client) {
    this.disuntik = klien;
  }

  private konteks(): { klien: S3Client; bucket: Record<NamaBucket, string> } {
    if (this.siap) return this.siap;
    const klien =
      this.disuntik ??
      new S3Client({
        endpoint: wajib('AWS_ENDPOINT_URL_S3'),
        region: process.env.AWS_REGION || 'ap-southeast-1',
        forcePathStyle: true,
        credentials: { accessKeyId: wajib('AWS_ACCESS_KEY_ID'), secretAccessKey: wajib('AWS_SECRET_ACCESS_KEY') },
      });
    this.siap = {
      klien,
      bucket: {
        private: process.env.STORAGE_BUCKET_PRIVATE || 'hmif-private',
        public: process.env.STORAGE_BUCKET_PUBLIC || 'hmif-public',
      },
    };
    return this.siap;
  }

  private bucketNyata(key: string): string {
    return this.konteks().bucket[bucketUntuk(key)];
  }

  async put(key: string, data: Buffer | Blob, contentType: string, opts?: OpsiPut): Promise<{ key: string }> {
    const jenis = pastikanBucketCocok(key, opts?.public);
    const { klien, bucket } = this.konteks();
    if (!opts?.upsert && (await this.exists(key))) {
      throw new Error(`Gagal mengunggah "${key}" ke bucket ${jenis}: objek dengan key ini sudah ada.`);
    }
    const isi = data instanceof Blob ? Buffer.from(await data.arrayBuffer()) : data;
    await klien.send(new PutObjectCommand({ Bucket: bucket[jenis], Key: key, Body: isi, ContentType: contentType }));
    return { key };
  }

  async get(key: string): Promise<Buffer> {
    try {
      const r = await this.konteks().klien.send(new GetObjectCommand({ Bucket: this.bucketNyata(key), Key: key }));
      if (!r.Body) throw new Error('isi kosong');
      return Buffer.from(await r.Body.transformToByteArray());
    } catch (e) {
      throw new Error(`Gagal mengambil "${key}": ${tidakAda(e) ? 'objek tidak ditemukan' : e instanceof Error ? e.message : String(e)}`);
    }
  }

  async getSignedUrl(key: string, expiresInSeconds: number): Promise<string> {
    if (!Number.isFinite(expiresInSeconds) || expiresInSeconds <= 0) {
      throw new Error(`Umur signed URL harus positif (diminta ${expiresInSeconds}).`);
    }
    if (expiresInSeconds > MAKS_DETIK_SIGNED_URL) {
      throw new Error(`Umur signed URL ${expiresInSeconds} detik melebihi batas ${MAKS_DETIK_SIGNED_URL} detik.`);
    }
    const { klien } = this.konteks();
    return tandaiUrl(klien, new GetObjectCommand({ Bucket: this.bucketNyata(key), Key: key }), {
      expiresIn: expiresInSeconds,
    });
  }

  async getSignedUrls(keys: string[], expiresInSeconds: number): Promise<Map<string, string>> {
    const hasil = new Map<string, string>();
    await Promise.all(
      [...new Set(keys)].map(async (k) => {
        const u = await this.getSignedUrl(k, expiresInSeconds).catch(() => null);
        if (u) hasil.set(k, u);
      }),
    );
    return hasil;
  }

  /** URL permanen untuk key publik: disajikan rute aplikasi, bukan bucket terbuka. */
  getPublicUrl(key: string): string {
    if (bucketUntuk(key) !== 'public') {
      throw new SalahBucketError(`"${key}" bukan key bucket publik; pakai getSignedUrl().`);
    }
    const dasar = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '');
    return `${dasar}/api/berkas-publik/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async delete(key: string): Promise<void> {
    await this.konteks().klien.send(new DeleteObjectCommand({ Bucket: this.bucketNyata(key), Key: key }));
  }

  async list(prefix: string): Promise<StorageObject[]> {
    const { klien, bucket } = this.konteks();
    const sasaran: NamaBucket[] = prefix ? [bucketUntuk(prefix)] : ['private', 'public'];
    const hasil: StorageObject[] = [];
    for (const jenis of sasaran) {
      let token: string | undefined;
      do {
        const r = await klien.send(
          new ListObjectsV2Command({ Bucket: bucket[jenis], Prefix: prefix || undefined, ContinuationToken: token }),
        );
        for (const o of r.Contents ?? []) {
          if (!o.Key) continue;
          hasil.push({ key: o.Key, size: o.Size ?? 0, contentType: null, updatedAt: o.LastModified ?? null });
        }
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
      } while (token);
    }
    return hasil;
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.konteks().klien.send(new HeadObjectCommand({ Bucket: this.bucketNyata(key), Key: key }));
      return true;
    } catch (e) {
      if (tidakAda(e)) return false;
      throw e;
    }
  }
}
