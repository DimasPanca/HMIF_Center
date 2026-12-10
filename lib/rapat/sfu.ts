/**
 * sfu — proksi Cloudflare Realtime SFU & TURN untuk Rapat Daring (ADR-084). SERVER-ONLY.
 *
 * Peramban tidak pernah memegang token aplikasi Cloudflare: semua panggilan SFU lewat server, yang lebih dulu
 * memastikan pemanggil peserta sah rapat dan hanya menarik trek peserta rapat yang sama (`sesiRemoteSah`).
 * `RAPAT_SFU=palsu` (hanya di luar produksi) dipakai e2e: tidak ada jaringan, klien tak membuat koneksi media.
 */
import { z } from 'zod';

if (typeof window !== 'undefined') throw new Error('lib/rapat/sfu.ts adalah modul server-only.');

const BASIS = 'https://rtc.live.cloudflare.com/v1';
const BATAS_WAKTU_MS = 10_000;
const STUN: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const UMUR_TURN_DETIK = 4 * 60 * 60;

export function sfuPalsu(): boolean {
  return process.env.RAPAT_SFU === 'palsu' && process.env.NODE_ENV !== 'production';
}

export function sfuSiap(): boolean {
  return sfuPalsu() || Boolean(process.env.CF_REALTIME_APP_ID && process.env.CF_REALTIME_APP_TOKEN);
}

const idSfu = z.string().min(1).max(100);

export const SkemaOpSfu = z.discriminatedUnion('op', [
  z.object({ op: z.literal('sesi') }),
  z.object({
    op: z.literal('trek'),
    sdp: z.string().max(100_000).optional(),
    trek: z
      .array(
        z.discriminatedUnion('lokasi', [
          z.object({ lokasi: z.literal('lokal'), mid: z.string().min(1).max(10), nama: idSfu }),
          z.object({ lokasi: z.literal('remote'), sesi: idSfu, nama: idSfu, rid: z.string().min(1).max(8).optional() }),
        ]),
      )
      .min(1)
      .max(64),
  }),
  z.object({ op: z.literal('renegosiasi'), sdp: z.string().min(1).max(100_000) }),
  z.object({ op: z.literal('tutup'), sdp: z.string().max(100_000).optional(), mid: z.array(z.string().min(1).max(10)).min(1).max(64) }),
]);
export type OpSfu = z.infer<typeof SkemaOpSfu>;

export type HasilSfu = { ok: true; data: unknown } | { ok: false; status: number; pesan: string };

function permintaan(sesiSaya: string | null, op: OpSfu): { metode: 'POST' | 'PUT'; jalur: string; badan?: unknown } | null {
  if (op.op === 'sesi') return { metode: 'POST', jalur: '/sessions/new' };
  if (!sesiSaya) return null;
  const s = `/sessions/${encodeURIComponent(sesiSaya)}`;
  switch (op.op) {
    case 'trek':
      return {
        metode: 'POST',
        jalur: `${s}/tracks/new`,
        badan: {
          ...(op.sdp ? { sessionDescription: { type: 'offer', sdp: op.sdp } } : {}),
          tracks: op.trek.map((t) =>
            t.lokasi === 'lokal'
              ? { location: 'local', mid: t.mid, trackName: t.nama }
              : { location: 'remote', sessionId: t.sesi, trackName: t.nama, ...(t.rid ? { simulcast: { preferredRid: t.rid } } : {}) },
          ),
        },
      };
    case 'renegosiasi':
      return { metode: 'PUT', jalur: `${s}/renegotiate`, badan: { sessionDescription: { type: 'answer', sdp: op.sdp } } };
    case 'tutup':
      return {
        metode: 'PUT',
        jalur: `${s}/tracks/close`,
        badan: {
          tracks: op.mid.map((mid) => ({ mid })),
          ...(op.sdp ? { sessionDescription: { type: 'offer', sdp: op.sdp } } : {}),
          force: !op.sdp,
        },
      };
  }
}

export async function panggilSfu(sesiSaya: string | null, op: OpSfu, ambil: typeof fetch = fetch): Promise<HasilSfu> {
  if (sfuPalsu()) return { ok: true, data: { palsu: true, sessionId: sesiSaya ?? `palsu-${crypto.randomUUID()}` } };
  const appId = process.env.CF_REALTIME_APP_ID;
  const token = process.env.CF_REALTIME_APP_TOKEN;
  if (!appId || !token) return { ok: false, status: 503, pesan: 'Rapat daring belum disiapkan Admin.' };
  const p = permintaan(sesiSaya, op);
  if (!p) return { ok: false, status: 409, pesan: 'Sesi media belum dibuat.' };
  try {
    const res = await ambil(`${BASIS}/apps/${encodeURIComponent(appId)}${p.jalur}`, {
      method: p.metode,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(p.badan ? { body: JSON.stringify(p.badan) } : {}),
      signal: AbortSignal.timeout(BATAS_WAKTU_MS),
    });
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      // Alasan dari Cloudflare hanya ke log server (tanpa SDP/token), bukan ke peramban.
      const e = (data ?? {}) as { errorCode?: unknown; errorDescription?: unknown };
      console.warn(`[rapat/sfu] ${op.op} ditolak Cloudflare ${res.status}: ${String(e.errorCode ?? '-')} ${String(e.errorDescription ?? '').slice(0, 200)}`);
      return { ok: false, status: 502, pesan: 'Server video sedang bermasalah. Coba lagi.' };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, status: 504, pesan: 'Server video tidak menjawab. Coba lagi.' };
  }
}

/** Server ICE untuk peramban: kredensial TURN Cloudflare berumur pendek, atau STUN saja bila TURN tak tersedia. */
export async function serverIce(ambil: typeof fetch = fetch): Promise<RTCIceServer[]> {
  const kunci = process.env.CF_TURN_KEY_ID;
  const token = process.env.CF_TURN_KEY_TOKEN;
  if (!kunci || !token || sfuPalsu()) return STUN;
  try {
    const res = await ambil(`${BASIS}/turn/keys/${encodeURIComponent(kunci)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: UMUR_TURN_DETIK }),
      signal: AbortSignal.timeout(BATAS_WAKTU_MS),
    });
    if (!res.ok) return STUN;
    const data = (await res.json().catch(() => null)) as { iceServers?: RTCIceServer[] } | null;
    return Array.isArray(data?.iceServers) && data.iceServers.length ? data.iceServers : STUN;
  } catch {
    return STUN;
  }
}

export function sesiRemoteSah(sesiDiminta: string[], sesiPesertaMasuk: string[]): boolean {
  const sah = new Set(sesiPesertaMasuk);
  return sesiDiminta.every((s) => sah.has(s));
}
