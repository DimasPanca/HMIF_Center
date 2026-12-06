/**
 * Pintu masuk storage — satu-satunya yang diimpor kode fitur.
 *
 *     import { storage, keys, DETIK_SIGNED_URL } from '@/lib/storage';
 *
 *     await storage.put(keys.notaMaster(uuid), buf, 'image/webp');
 *     const url = await storage.getSignedUrl(keys.notaMaster(uuid), DETIK_SIGNED_URL);
 *
 * Kode fitur TIDAK PERNAH mengimpor `supabase-adapter` atau adapter lain
 * secara langsung, dan tidak pernah menulis path sebagai string. Dengan
 * begitu mengganti STORAGE_DRIVER benar-benar cukup mengubah satu baris
 * environment — bukan mencari-cari pemanggilan yang tersebar.
 *
 * Sumber: SYSTEM_DESIGN §12.1 · docs/ai/tasks/P1-fondasi.md T-044
 */

import { DETIK_SIGNED_URL as DETIK_SIGNED_URL_BAWAAN, type StorageAdapter } from './adapter';
import { GoogleDriveAdapter } from './gdrive-adapter';
import { LocalDiskAdapter } from './local-adapter';
import { S3Adapter } from './s3-adapter';
import { SupabaseStorageAdapter } from './supabase-adapter';

export {
  DETIK_SIGNED_URL,
  MAKS_DETIK_SIGNED_URL,
  NotImplementedError,
  SalahBucketError,
  type OpsiPut,
  type StorageAdapter,
  type StorageObject,
} from './adapter';

export { bucketUntuk, keys, type NamaBucket } from './keys';

export function buatAdapter(driver = process.env.STORAGE_DRIVER): StorageAdapter {
  switch (driver) {
    case 'gdrive':
      return new GoogleDriveAdapter();
    case 'local':
      return new LocalDiskAdapter();
    case undefined:
    case '':
    case 's3':
      // Bawaan sejak ADR-078: Neon Object Storage (S3-compatible).
      return new S3Adapter();
    case 'supabase':
      return new SupabaseStorageAdapter();
    default:
      // Salah ketik pada nama driver jangan diam-diam jatuh ke bawaan.
      // Deployment yang dikira memakai driver lain tetapi sebenarnya menulis
      // ke tempat bawaan adalah kegagalan yang baru ketahuan saat mencari
      // berkas yang tidak ada di tempat yang dikira.
      throw new Error(
        `STORAGE_DRIVER="${driver}" tidak dikenal. ` +
          `Pilihannya: s3 (bawaan), supabase, gdrive, local.`,
      );
  }
}

// Malas, bukan langsung. Adapter menuntut kredensialnya (AWS_* untuk S3)
// sudah ada saat dibuat; membuatnya di module scope
// akan menggagalkan `next build` di berkas mana pun yang sekadar mengimpor
// tipe dari sini.
let instans: StorageAdapter | null = null;

export const storage: StorageAdapter = new Proxy({} as StorageAdapter, {
  get(_target, prop: string | symbol) {
    instans ??= buatAdapter();
    const nilai = Reflect.get(instans as object, prop) as unknown;
    return typeof nilai === 'function' ? nilai.bind(instans) : nilai;
  },
});

/**
 * Signed URL (bawaan 5 menit, SYSTEM_DESIGN §18.1) untuk banyak key privat
 * sekaligus. Key yang gagal ditandatangani (berkas hilang) tidak ada di hasil.
 */
export async function urlBertanda(daftar: string[], detik = DETIK_SIGNED_URL_BAWAAN): Promise<Map<string, string>> {
  const a = storage;
  if (a.getSignedUrls) return a.getSignedUrls(daftar, detik);
  const hasil = new Map<string, string>();
  await Promise.all(
    [...new Set(daftar)].map(async (k) => {
      const u = await a.getSignedUrl(k, detik).catch(() => null);
      if (u) hasil.set(k, u);
    }),
  );
  return hasil;
}

/** Membuang instans yang tersimpan. Untuk test yang mengganti driver. */
export function resetStorage(): void {
  instans = null;
}
