/**
 * POST /api/rapat/[kode]/sfu — proksi Cloudflare Realtime SFU (ADR-084). Badan `OpSfu`. Peserta harus MASUK; trek
 * remote hanya boleh dari sesi peserta MASUK rapat yang sama. Panggilan jaringan dilakukan di luar transaksi DB.
 */
import { withServiceContext } from '@/lib/db/with-audit-context';
import { gagal, sukses } from '@/lib/http/respond';
import { jawab, kodeSah, kodeTakDikenal, pemanggilRapat, tanpaPemanggil } from '@/lib/rapat/pemanggil';
import { infoSfu, setelSesiSfu } from '@/lib/rapat/service';
import { panggilSfu, serverIce, sesiRemoteSah, sfuPalsu, sfuSiap, SkemaOpSfu } from '@/lib/rapat/sfu';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  if (!kodeSah(kode)) return kodeTakDikenal();
  if (!sfuSiap()) return gagal('BELUM_DISIAPKAN', 'Rapat daring belum disiapkan Admin.', { status: 503 });
  const p = await pemanggilRapat(kode);
  if (!p) return tanpaPemanggil();
  const op = SkemaOpSfu.safeParse(await req.json().catch(() => null));
  if (!op.success) return gagal('VALIDASI_GAGAL', 'Permintaan media tidak sah.', { status: 422 });

  const info = await withServiceContext((tx) => infoSfu(tx, p, kode));
  if (!info.ok) return jawab(info);
  if (op.data.op === 'trek') {
    const remote = op.data.trek.flatMap((t) => (t.lokasi === 'remote' ? [t.sesi] : []));
    if (!sesiRemoteSah(remote, info.nilai.sesiSah)) return gagal('DILARANG', 'Trek peserta lain tidak tersedia.', { status: 403 });
  }

  const h = await panggilSfu(op.data.op === 'sesi' ? null : info.nilai.sesiSaya, op.data);
  if (!h.ok) return gagal('SFU_GAGAL', h.pesan, { status: h.status });
  if (op.data.op === 'sesi') {
    const sesi = (h.data as { sessionId?: unknown } | null)?.sessionId;
    if (typeof sesi !== 'string') return gagal('SFU_GAGAL', 'Server video tidak memberi sesi.', { status: 502 });
    await withServiceContext((tx) => setelSesiSfu(tx, info.nilai.pesertaId, sesi));
    return sukses({ sessionId: sesi, palsu: sfuPalsu(), iceServers: await serverIce() });
  }
  return sukses(h.data);
}
