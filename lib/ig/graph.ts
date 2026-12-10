/**
 * Klien Instagram Graph API — Business Discovery (ADR-085). SERVER-ONLY.
 *
 * - Semua panggilan dari server; token tidak pernah keluar dari modul ini (pesan galat disamarkan).
 * - `appsecret_proof` (HMAC-SHA256 token dengan app secret) dikirim bila `META_APP_SECRET` ada.
 * - Pemakaian kuota dibaca dari `X-App-Usage` dan `X-Business-Use-Case-Usage` (persen).
 * - Coba ulang hanya untuk galat jaringan/5xx/sementara (1×, jeda acak 2–4 detik). Pembatasan Meta
 *   (4/17/32/613/80001/80002) tidak dicoba ulang supaya tidak terjadi retry storm.
 */
import { createHmac } from 'node:crypto';

import type { KonfigIg } from './konfig';

if (typeof window !== 'undefined') throw new Error('lib/ig/graph.ts adalah modul server-only.');

export type GolonganGalat = 'BATAS' | 'TOKEN' | 'AKUN' | 'SEMENTARA' | 'LAIN';
export type JenisMedia = 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';

export interface PosGraph {
  mediaId: string;
  kode: string;
  permalink: string;
  /** ISO UTC. */
  waktu: string;
  caption: string;
  jenis: JenisMedia;
  /** URL CDN gambar (≤3) untuk dibaca AI visi; kedaluwarsa, tidak disimpan permanen. */
  gambar: string[];
}

export interface PakaiMeta {
  /** Nilai tertinggi call_count/total_cputime/total_time (persen). */
  persen: number;
  /** `estimated_time_to_regain_access` (menit) bila Meta menyebutkannya. */
  pulihMenit: number | null;
  mentah: Record<string, unknown>;
}

export type HasilHalaman =
  | { ok: true; pos: PosGraph[]; setelah: string | null; pakai: PakaiMeta }
  | { ok: false; golongan: GolonganGalat; pesan: string; pakai: PakaiMeta | null };

interface OpsiJaringan {
  ambil?: typeof fetch;
  tidur?: (ms: number) => Promise<void>;
}

const BATAS_WAKTU_MS = 30_000;
const DASAR = 'https://graph.facebook.com';
const FIELDS_MEDIA = '{id,caption,media_type,media_url,permalink,timestamp,children{media_type,media_url}}';
const MAKS_GAMBAR = 3;

export const buktiRahasia = (token: string, secret: string) => createHmac('sha256', secret).update(token).digest('hex');

export function fieldsDiscovery(username: string, batas: number, setelah?: string): string {
  const media = setelah ? `media.after(${setelah}).limit(${batas})` : `media.limit(${batas})`;
  return `business_discovery.username(${username}){username,media_count,${media}${FIELDS_MEDIA}}`;
}

export function kodeDariPermalink(url: string): string | null {
  const m = /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/([A-Za-z0-9_-]{1,40})\/?/.exec(url);
  return m ? m[1]! : null;
}

function angka(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function jsonAman(teks: string | null): unknown {
  if (!teks) return null;
  try {
    return JSON.parse(teks);
  } catch {
    return null;
  }
}

export function uraiPakai(h: Headers): PakaiMeta {
  const mentah: Record<string, unknown> = {};
  let persen = 0;
  let pulihMenit: number | null = null;
  const catat = (o: Record<string, unknown>) => {
    persen = Math.max(persen, angka(o.call_count), angka(o.total_cputime), angka(o.total_time));
    const p = angka(o.estimated_time_to_regain_access);
    if (p > 0) pulihMenit = Math.max(pulihMenit ?? 0, p);
  };
  const app = jsonAman(h.get('x-app-usage'));
  if (app && typeof app === 'object') {
    mentah.app = app;
    catat(app as Record<string, unknown>);
  }
  const buc = jsonAman(h.get('x-business-use-case-usage'));
  if (buc && typeof buc === 'object') {
    mentah.buc = buc;
    for (const daftar of Object.values(buc as Record<string, unknown>))
      if (Array.isArray(daftar)) for (const o of daftar) if (o && typeof o === 'object') catat(o as Record<string, unknown>);
  }
  return { persen, pulihMenit, mentah };
}

export function golongGalat(code: number): GolonganGalat {
  if ([4, 17, 32, 613, 80001, 80002].includes(code)) return 'BATAS';
  if (code === 190) return 'TOKEN';
  if (code === 100 || code === 110) return 'AKUN';
  if (code === 1 || code === 2) return 'SEMENTARA';
  return 'LAIN';
}

/** Ganti token, app secret, dan proof dengan *** (untuk log & panel). */
export function samarkan(teks: string, k: Pick<KonfigIg, 'token' | 'appSecret'>): string {
  let t = teks;
  const rahasia = [k.token, k.appSecret, k.token && k.appSecret ? buktiRahasia(k.token, k.appSecret) : null];
  for (const r of rahasia) if (r) t = t.split(r).join('***');
  return t.slice(0, 300);
}

function urlGraph(k: KonfigIg, jalur: string, param: Record<string, string>): string {
  const u = new URL(`${DASAR}/${k.versi}/${jalur}`);
  for (const [a, b] of Object.entries(param)) u.searchParams.set(a, b);
  return u.toString();
}

const tidurAsli = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface ItemMedia {
  id?: unknown;
  caption?: unknown;
  media_type?: unknown;
  media_url?: unknown;
  permalink?: unknown;
  timestamp?: unknown;
  children?: { data?: Array<{ media_type?: unknown; media_url?: unknown }> };
}

function uraiPos(m: ItemMedia): PosGraph | null {
  const permalink = typeof m.permalink === 'string' ? m.permalink : '';
  const kode = kodeDariPermalink(permalink);
  const waktu = typeof m.timestamp === 'string' ? new Date(m.timestamp.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : null;
  if (!kode || typeof m.id !== 'string' || !waktu || Number.isNaN(waktu.getTime())) return null;
  const jenis: JenisMedia = m.media_type === 'CAROUSEL_ALBUM' || m.media_type === 'VIDEO' ? m.media_type : 'IMAGE';
  const gambar: string[] = [];
  if (jenis === 'IMAGE' && typeof m.media_url === 'string') gambar.push(m.media_url);
  if (jenis === 'CAROUSEL_ALBUM')
    for (const c of m.children?.data ?? []) if (c.media_type === 'IMAGE' && typeof c.media_url === 'string') gambar.push(c.media_url);
  return {
    mediaId: m.id,
    kode,
    permalink,
    waktu: waktu.toISOString(),
    caption: typeof m.caption === 'string' ? m.caption.slice(0, 5000) : '',
    jenis,
    gambar: gambar.slice(0, MAKS_GAMBAR),
  };
}

/** Satu halaman postingan akun target lewat Business Discovery. */
export async function ambilHalaman(
  k: KonfigIg,
  username: string,
  batas: number,
  setelah: string | undefined,
  { ambil = fetch, tidur = tidurAsli }: OpsiJaringan = {},
): Promise<HasilHalaman> {
  if (!k.token || !k.igId) return { ok: false, golongan: 'TOKEN', pesan: 'Token Instagram belum disiapkan.', pakai: null };
  const param: Record<string, string> = { fields: fieldsDiscovery(username, batas, setelah), access_token: k.token };
  if (k.appSecret) param.appsecret_proof = buktiRahasia(k.token, k.appSecret);
  const url = urlGraph(k, k.igId, param);

  let terakhir: HasilHalaman = { ok: false, golongan: 'SEMENTARA', pesan: 'Tidak ada jawaban.', pakai: null };
  for (let coba = 0; coba < 2; coba++) {
    if (coba > 0) await tidur(2000 + Math.floor(Math.random() * 2000));
    let res: Response;
    try {
      res = await ambil(url, { signal: AbortSignal.timeout(BATAS_WAKTU_MS), cache: 'no-store' });
    } catch (e) {
      terakhir = { ok: false, golongan: 'SEMENTARA', pesan: samarkan(`Jaringan: ${e instanceof Error ? e.message : String(e)}`, k), pakai: null };
      continue;
    }
    const pakai = uraiPakai(res.headers);
    const isi = (await res.json().catch(() => null)) as {
      error?: { code?: unknown; error_subcode?: unknown; message?: unknown };
      business_discovery?: { media?: { data?: ItemMedia[]; paging?: { cursors?: { after?: unknown } } } };
    } | null;
    if (isi?.error) {
      const golongan = golongGalat(angka(isi.error.code));
      terakhir = {
        ok: false,
        golongan,
        pesan: samarkan(`Meta ${angka(isi.error.code)}: ${typeof isi.error.message === 'string' ? isi.error.message : ''}`, k),
        pakai,
      };
      if (golongan === 'SEMENTARA' || res.status >= 500) continue;
      return terakhir;
    }
    if (!res.ok || !isi) {
      terakhir = { ok: false, golongan: res.status >= 500 ? 'SEMENTARA' : 'LAIN', pesan: `HTTP ${res.status}`, pakai };
      if (res.status >= 500) continue;
      return terakhir;
    }
    const media = isi.business_discovery?.media;
    const kursor = media?.paging?.cursors?.after;
    return {
      ok: true,
      pos: (media?.data ?? []).map(uraiPos).filter((p): p is PosGraph => p !== null),
      setelah: typeof kursor === 'string' && kursor ? kursor : null,
      pakai,
    };
  }
  return terakhir;
}

export interface StatusToken {
  sah: boolean;
  /** `expires_at` 0: token tidak kedaluwarsa (token Page jangka panjang). */
  abadi: boolean;
  berlakuSampai: Date | null;
  aksesDataSampai: Date | null;
  galat: string | null;
}

/** `GET /debug_token` dengan token aplikasi `{app-id}|{app-secret}`. `null` bila app id/secret tidak ada. */
export async function periksaToken(k: KonfigIg, { ambil = fetch }: OpsiJaringan = {}): Promise<StatusToken | null> {
  if (!k.token || !k.appId || !k.appSecret) return null;
  const url = urlGraph(k, 'debug_token', { input_token: k.token, access_token: `${k.appId}|${k.appSecret}` });
  try {
    const res = await ambil(url, { signal: AbortSignal.timeout(BATAS_WAKTU_MS), cache: 'no-store' });
    const isi = (await res.json().catch(() => null)) as {
      data?: { is_valid?: unknown; expires_at?: unknown; data_access_expires_at?: unknown; error?: { message?: unknown } };
      error?: { message?: unknown };
    } | null;
    const d = isi?.data;
    // Meta sedang bermasalah (5xx tanpa jawaban JSON): belum diperiksa, bukan token rusak (review M-1).
    if (!d && !isi?.error && res.status >= 500) return null;
    if (!d) {
      const pesan = typeof isi?.error?.message === 'string' ? isi.error.message : `HTTP ${res.status}`;
      return { sah: false, abadi: false, berlakuSampai: null, aksesDataSampai: null, galat: samarkan(pesan, k) };
    }
    const habis = angka(d.expires_at);
    const akses = angka(d.data_access_expires_at);
    return {
      sah: d.is_valid === true,
      abadi: habis === 0,
      berlakuSampai: habis ? new Date(habis * 1000) : null,
      aksesDataSampai: akses ? new Date(akses * 1000) : null,
      galat: typeof d.error?.message === 'string' ? samarkan(d.error.message, k) : null,
    };
  } catch {
    return null; // jaringan putus / batas waktu: coba lagi jalan berikutnya, bukan token rusak (review M-1)
  }
}
