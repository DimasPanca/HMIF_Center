import { type JenisRujukan, REGISTRI } from '@/lib/dhana/agent/aksi';
import type { DrafKlien } from '@/lib/dhana/agent/susun';

/**
 * Jalankan draf Dhana di PERAMBAN setelah pengguna menekan konfirmasi (ADR-080). Setiap langkah
 * memanggil route fitur biasa, jadi guard, RLS, validasi, dan audit route itu tetap berlaku. Header
 * `X-Via: dhana` membuat baris audit ber-user agent "… (via Dhana)".
 */
export const LABEL_RUJUKAN: Record<JenisRujukan, string> = {
  departemen: 'departemen',
  proker: 'program kerja',
  kepanitiaan: 'acara',
  ruangan: 'ruangan',
  chart_gantt: 'Gantt departemen',
};

/** Ganti `{id}` di seluruh nilai teks body (mis. `group_id` task Gantt). */
function pasangId(nilai: unknown, id: string | null): unknown {
  if (id === null) return nilai;
  if (nilai === '{id}') return id;
  if (Array.isArray(nilai)) return nilai.map((x) => pasangId(x, id));
  if (nilai && typeof nilai === 'object') return Object.fromEntries(Object.entries(nilai).map(([k, v]) => [k, pasangId(v, id)]));
  return nilai;
}

type Pengambil = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;

export type HasilJalan = { ok: true; tautan: string } | { ok: false; tahap: number; pesan: string; tautanSebagian?: string };

export async function jalankanDraf(
  draf: DrafKlien,
  isi: Record<string, unknown>,
  rujukan: Record<string, string | null>,
  fetcher: Pengambil = (u, i) => fetch(u, i),
): Promise<HasilJalan> {
  const aksi = Object.hasOwn(REGISTRI, draf.aksi) ? REGISTRI[draf.aksi] : undefined;
  if (!aksi) return { ok: false, tahap: 0, pesan: 'Aksi ini tidak dikenal.' };

  const p = aksi.skemaAi.safeParse(isi);
  if (!p.success) {
    const i = p.error.issues[0];
    return { ok: false, tahap: 0, pesan: i ? `${i.path.join('.') || 'Isian'}: ${i.message}` : 'Isian belum lengkap.' };
  }
  for (const r of draf.rujukan) if (r.wajib && !rujukan[r.medan]) return { ok: false, tahap: 0, pesan: `Pilih ${LABEL_RUJUKAN[r.jenis]} dulu.` };

  const langkah = aksi.langkah(p.data, rujukan);
  let id: string | null = null;
  for (let i = 0; i < langkah.length; i++) {
    const l = langkah[i]!;
    const sebagian = id ? { tautanSebagian: aksi.tautanHasil(id, rujukan, p.data) } : {};
    try {
      const res = await fetcher(l.url.replace('{id}', encodeURIComponent(id ?? '')), {
        method: l.metode,
        headers: { 'Content-Type': 'application/json', 'X-Via': 'dhana' },
        body: JSON.stringify(pasangId(l.body, id)),
      });
      const d = (await res.json().catch(() => null)) as { ok?: boolean; data?: { id?: unknown }; error?: { message?: string } } | null;
      if (!res.ok || !d?.ok) return { ok: false, tahap: i, pesan: d?.error?.message ?? `Gagal menyimpan (HTTP ${res.status}).`, ...sebagian };
      if (typeof d.data?.id === 'string') id ??= d.data.id;
    } catch {
      return { ok: false, tahap: i, pesan: 'Koneksi terputus. Periksa internet lalu coba lagi.', ...sebagian };
    }
  }
  return { ok: true, tautan: aksi.tautanHasil(id ?? '', rujukan, p.data) };
}
