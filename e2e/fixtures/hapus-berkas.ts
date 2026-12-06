/**
 * Membersihkan berkas yang dibuat gate e2e dari bucket privat (Neon Object Storage, ADR-078).
 *
 * Baris DB terhapus kaskade, berkasnya tidak. Gagal diam-diam: pembersihan tidak boleh menggagalkan test,
 * dan tanpa kredensial AWS_* tidak ada yang bisa dibersihkan.
 */

import { DeleteObjectsCommand, S3Client } from '@aws-sdk/client-s3';

export async function hapusBerkasPrivat(env: Record<string, string | undefined>, keys: string[]): Promise<void> {
  const endpoint = env.AWS_ENDPOINT_URL_S3;
  const id = env.AWS_ACCESS_KEY_ID;
  const rahasia = env.AWS_SECRET_ACCESS_KEY;
  if (!endpoint || !id || !rahasia || keys.length === 0) return;
  const s3 = new S3Client({
    endpoint,
    region: env.AWS_REGION || 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: id, secretAccessKey: rahasia },
  });
  try {
    await s3.send(
      new DeleteObjectsCommand({
        Bucket: env.STORAGE_BUCKET_PRIVATE || 'hmif-private',
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }),
    );
  } catch {
    // lihat kepala berkas
  } finally {
    s3.destroy();
  }
}
