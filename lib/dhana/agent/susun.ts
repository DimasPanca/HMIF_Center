import type { RoleCode } from '@/lib/auth/permissions';
import type { Amplop } from '@/lib/dhana/agent/amplop';
import { bolehAksi, type JenisRujukan, type KodeAksi, petakanRujukan, REGISTRI } from '@/lib/dhana/agent/aksi';

/**
 * Ubah amplop `draf` dari model menjadi draf siap tampil di kartu konfirmasi (ADR-080). Pengaman:
 * aksi di luar REGISTRI atau di luar hak pengguna SELALU ditolak sebagai `terlarang`; isi divalidasi
 * dengan skema aksi; rujukan nama dipetakan ke id milik pengguna (karangan → null).
 */
export interface RujukanKlien {
  medan: string;
  jenis: JenisRujukan;
  wajib: boolean;
  terpilih: string | null;
  opsi: { id: string; nama: string }[];
}

export interface DrafKlien {
  aksi: KodeAksi;
  label: string;
  ringkasan: string;
  isi: Record<string, unknown>;
  rujukan: RujukanKlien[];
}

export function susunDraf(
  amplop: Extract<Amplop, { jenis: 'draf' }>,
  roles: readonly RoleCode[],
  opsi: Partial<Record<JenisRujukan, { id: string; nama: string }[]>>,
  kodeDept: readonly string[] = [],
): { ok: true; draf: DrafKlien } | { ok: false; galat: string; terlarang?: true } {
  const aksi = Object.hasOwn(REGISTRI, amplop.aksi) ? REGISTRI[amplop.aksi as KodeAksi] : undefined;
  if (!aksi || !bolehAksi(aksi, roles, kodeDept)) return { ok: false, galat: `Aksi ${amplop.aksi} tidak diizinkan.`, terlarang: true };

  const p = aksi.skemaAi.safeParse(amplop.isi);
  if (!p.success) {
    const i = p.error.issues[0];
    return { ok: false, galat: i ? `isi.${i.path.join('.')}: ${i.message}` : 'Isi draf tidak sah.' };
  }
  const terpilih = petakanRujukan(amplop.rujukan, aksi, opsi);
  return {
    ok: true,
    draf: {
      aksi: aksi.kode,
      label: aksi.label,
      ringkasan: amplop.ringkasan,
      isi: p.data,
      rujukan: aksi.rujukan.map((r) => ({ ...r, terpilih: terpilih[r.medan] ?? null, opsi: opsi[r.jenis] ?? [] })),
    },
  };
}
