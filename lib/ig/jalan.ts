/**
 * Satu jalan impor lomba dari Instagram Graph API (ADR-085, spec §5.3). SERVER-ONLY.
 *
 * Kunci → (jeda Meta?) → periksa token (≤ 1×/24 jam) → ambil tiap akun berurutan ke antrean (checkpoint per
 * akun) → proses antrean satu per satu (checkpoint per postingan) sampai anggaran AI atau waktu habis →
 * ringkasan + lepas kunci. Dipicu cron harian, endpoint penjadwal (`CRON_SECRET`), atau tombol panel.
 */
import type { DrafLomba } from '@/lib/radar/urai-ekstrak';

import type * as Antrean from './antrean';
import type { HasilPos } from './antrean';
import { edisiDari, putuskan, type CalonLomba } from './dedup';
import { ekstrakPos as ekstrakAsli } from './ekstrak';
import { ambilHalaman as ambilAsli, periksaToken as periksaAsli, type PosGraph } from './graph';
import { igSiap, konfigIg, type KonfigIg } from './konfig';
import type { muatLombaAktif, simpanKandidat } from './simpan';

if (typeof window !== 'undefined') throw new Error('lib/ig/jalan.ts adalah modul server-only.');

type AntreanApi = Pick<
  typeof Antrean,
  | 'ambilKunci'
  | 'lepasKunci'
  | 'bacaStatus'
  | 'simpanStatusToken'
  | 'tandaiTokenRusak'
  | 'simpanPakaiMeta'
  | 'setJeda'
  | 'catatPemakaian'
  | 'akunAktif'
  | 'tandaiAkun'
  | 'sisipkanPos'
  | 'pulihkanBasi'
  | 'kedaluwarsakan'
  | 'hitungAntrean'
  | 'klaimBerikut'
  | 'selesaikan'
  | 'gagalkan'
  | 'kembarHash'
>;

export interface DepsJalan {
  konfig: KonfigIg;
  ambilHalaman: typeof ambilAsli;
  periksaToken: typeof periksaAsli;
  ekstrakPos: typeof ekstrakAsli;
  antrean: AntreanApi;
  lomba: { muat: typeof muatLombaAktif; simpan: typeof simpanKandidat };
  sekarang: () => Date;
  hariIni: () => string;
}

export type Pemicu = 'cron' | 'tombol' | 'penjadwal';

export interface RingkasJalan {
  pemicu: Pemicu;
  dilewati?: 'SEDANG_BERJALAN' | 'BELUM_DISIAPKAN' | 'TANPA_PERIODE';
  akun: Array<{ username: string; diambil: number; masuk: number; galat?: string }>;
  diproses: Partial<Record<HasilPos | 'GAGAL', number>>;
  ai: number;
  visi: number;
  pakaiMeta: number | null;
  jeda: string | null;
  durasiMs: number;
  /** Galat tak terduga yang menghentikan jalan (review M-2). */
  galat?: string;
}

const UMUR_MAKS_MS = 45 * 86_400_000;
const HALAMAN = 50;
const GAGAL_AI_BERUNTUN = 3;
/** Satu postingan bisa memakan beberapa panggilan AI + unduhan poster; jangan mulai bila sisa waktu kurang (review I-1). */
const CADANGAN_WAKTU_MS = 60_000;
const JEDA_BAWAAN_MENIT = 60;
const TOKEN_DIPERIKSA_MS = 24 * 3_600_000;

const KOLOM_DETAIL = [
  'penyelenggara',
  'buka_daftar',
  'pelaksanaan',
  'pelaksanaan_teks',
  'biaya',
  'hadiah',
  'format',
  'lokasi',
  'sasaran',
  'tema',
  'tautan_panduan',
  'edisi',
] as const;

export function calonDari(d: DrafLomba): CalonLomba {
  return {
    nama: d.nama,
    penyelenggara: d.penyelenggara,
    edisi: edisiDari(d.edisi, d.nama),
    buka_daftar: d.buka_daftar || null,
    tenggat: d.tenggat || null,
    detail: Object.fromEntries(KOLOM_DETAIL.map((k) => [k, d[k]])),
  };
}

async function depsBawaan(): Promise<Omit<DepsJalan, 'konfig'>> {
  const [antrean, simpan] = await Promise.all([import('./antrean'), import('./simpan')]);
  const { tanggalHariIniJakarta } = await import('@/lib/utils/format-tanggal');
  return {
    ambilHalaman: ambilAsli,
    periksaToken: periksaAsli,
    ekstrakPos: ekstrakAsli,
    antrean,
    lomba: { muat: simpan.muatLombaAktif, simpan: simpan.simpanKandidat },
    sekarang: () => new Date(),
    hariIni: tanggalHariIniJakarta,
  };
}

export async function jalankanImporIg(
  /** `kunciDipegang`: pemanggil (rute tombol) sudah memegang kunci lewat `ambilKunci()`. */
  o: { pemicu: Pemicu; batasDetik?: number; kunciDipegang?: boolean },
  sebagian: Partial<DepsJalan> = {},
): Promise<RingkasJalan> {
  const konfig = sebagian.konfig ?? konfigIg();
  const r: RingkasJalan = {
    pemicu: o.pemicu,
    akun: [],
    diproses: {},
    ai: 0,
    visi: 0,
    pakaiMeta: null,
    jeda: null,
    durasiMs: 0,
  };
  if (!igSiap(konfig)) return { ...r, dilewati: 'BELUM_DISIAPKAN' };
  const d: DepsJalan = { konfig, ...(await depsBawaan()), ...sebagian } as DepsJalan;
  const a = d.antrean;
  const mulai = d.sekarang().getTime();
  const batasMs =
    (o.batasDetik ?? (o.pemicu === 'tombol' ? konfig.detikTombol : konfig.detikCron)) * 1000;
  const terpakai = () => d.sekarang().getTime() - mulai;
  const hariIni = d.hariIni();

  if (!o.kunciDipegang && !(await a.ambilKunci())) return { ...r, dilewati: 'SEDANG_BERJALAN' };
  const hitung = (h: HasilPos | 'GAGAL') => (r.diproses[h] = (r.diproses[h] ?? 0) + 1);
  const pakai = { meta: 0, gagalMeta: 0, ai: 0, visi: 0, gagalAi: 0 };
  let ambilOk = false;

  try {
    const status = await a.bacaStatus();
    const sekarang = d.sekarang();
    let bolehAmbil = !(status.jedaSampai && status.jedaSampai > sekarang);
    if (!bolehAmbil) r.jeda = status.jedaSampai!.toISOString();

    // ---- Token (≤ 1× per 24 jam)
    if (
      bolehAmbil &&
      (!status.token.diperiksaPada ||
        sekarang.getTime() - status.token.diperiksaPada.getTime() > TOKEN_DIPERIKSA_MS)
    ) {
      const t = await d.periksaToken(konfig);
      if (t) {
        await a.simpanStatusToken(t);
        if (!t.sah) bolehAmbil = false;
      }
    }

    const jeda = async (menit: number | null) => {
      const sampai = new Date(d.sekarang().getTime() + (menit ?? JEDA_BAWAAN_MENIT) * 60_000);
      await a.setJeda(sampai);
      r.jeda = sampai.toISOString();
      bolehAmbil = false;
    };

    // ---- Ambil: tiap akun berurutan, checkpoint per akun
    if (bolehAmbil) {
      for (const akun of await a.akunAktif(konfig.maksAkun)) {
        if (!bolehAmbil || terpakai() > batasMs * 0.4) break;
        const pertama = !akun.pertamaSelesai;
        // Berkala: halaman sebesar IG_POS_BERKALA, terus mengikuti kursor sampai checkpoint tercapai, maks. IG_POS_PERTAMA
        // postingan — celah karena cron terlewat atau token mati tidak hilang diam-diam (review I-4).
        const target = konfig.posPertama;
        const ukuran = pertama ? HALAMAN : konfig.posBerkala;
        const kursor = !pertama && akun.kursorBaru ? akun.kursorBaru.getTime() : null;
        const kumpul: PosGraph[] = [];
        let diambil = 0;
        let galat: string | undefined;
        let setelah: string | undefined;
        for (;;) {
          const h = await d.ambilHalaman(
            konfig,
            akun.username,
            Math.min(ukuran, target - diambil),
            setelah,
          );
          pakai.meta++;
          if (h.pakai) {
            await a.simpanPakaiMeta(h.pakai);
            r.pakaiMeta = h.pakai.persen;
          }
          if (!h.ok) {
            pakai.gagalMeta++;
            galat = h.pesan;
            if (h.golongan === 'BATAS') await jeda(h.pakai?.pulihMenit ?? null);
            if (h.golongan === 'TOKEN') {
              await a.tandaiTokenRusak(h.pesan);
              bolehAmbil = false;
            }
            break;
          }
          diambil += h.pos.length;
          const batasUmur = d.sekarang().getTime() - UMUR_MAKS_MS;
          const segar = h.pos.filter((p) => Date.parse(p.waktu) >= batasUmur);
          const baru = kursor === null ? segar : segar.filter((p) => Date.parse(p.waktu) > kursor);
          kumpul.push(...baru);
          if (h.pakai.persen >= konfig.ambangKuota) await jeda(h.pakai.pulihMenit);
          const lanjut =
            bolehAmbil &&
            h.setelah &&
            diambil < target &&
            baru.length === h.pos.length &&
            terpakai() < batasMs * 0.4;
          if (!lanjut) break;
          setelah = h.setelah!;
        }
        const masuk = kumpul.length ? await a.sisipkanPos(akun.username, kumpul) : 0;
        if (galat) {
          await a.tandaiAkun(akun.username, { ok: false, galat });
          r.akun.push({ username: akun.username, diambil, masuk, galat });
        } else {
          ambilOk = true;
          await a.tandaiAkun(akun.username, { ok: true, pertamaSelesai: pertama });
          r.akun.push({ username: akun.username, diambil, masuk });
        }
      }
    }

    // ---- Proses antrean: satu per satu, checkpoint per postingan
    await a.pulihkanBasi();
    await a.kedaluwarsakan();
    const lomba = await d.lomba.muat();
    if (!lomba) {
      r.dilewati = 'TANPA_PERIODE';
    } else {
      const terbaruDulu = (await a.hitungAntrean()).antre > 2 * konfig.maksAi;
      const dicoba: string[] = [];
      // Beberapa pekerja membaca postingan bersamaan (klaim antrean aman lewat SKIP LOCKED). Tiap postingan yang sedang
      // dibaca memesan 1 panggilan AI agar anggaran per jalan tidak terlampaui; `berhenti` dipasang bila AI mati.
      let dipesan = 0;
      let berhenti = false;
      // Satu kegagalan AI bisa sementara (batas per menit); berhenti setelah beberapa gagal berturut-turut.
      let gagalBeruntun = 0;
      // Caption yang sama (repost lintas akun) menunggu postingan kembarnya selesai, lalu menjadi REPOST tanpa AI.
      const sedangDibaca = new Map<string, Promise<void>>();
      // Pembacaan AI berjalan bersamaan, tetapi keputusan dedup + simpan mengikuti urutan klaim (giliran): hasilnya
      // sama dengan pemrosesan satu per satu (LOMBA_BARU lalu PERPANJANG/DIPERBARUI, bukan dua LOMBA_BARU, dan
      // postingan lama tidak didahului postingan perpanjangannya). Klaim + giliran + antrean hash diambil berurutan
      // sehingga setiap penantian hanya menunggu postingan yang diklaim lebih dulu (tanpa kebuntuan).
      let ekorGiliran: Promise<void> = Promise.resolve();
      let antrianKlaim: Promise<unknown> = Promise.resolve();
      const berurut = <T>(f: () => Promise<T>): Promise<T> => {
        const h = antrianKlaim.then(f);
        antrianKlaim = h.catch(() => undefined);
        return h;
      };
      const pekerja = async (): Promise<void> => {
        while (
          !berhenti &&
          pakai.ai + dipesan < konfig.maksAi &&
          terpakai() < batasMs - CADANGAN_WAKTU_MS
        ) {
          dipesan++;
          const k = await berurut(async () => {
            const p = await a.klaimBerikut(terbaruDulu, dicoba);
            if (!p) return null;
            dicoba.push(p.kode);
            const giliranSebelum = ekorGiliran;
            let lepasGiliran!: () => void;
            ekorGiliran = new Promise<void>((r) => (lepasGiliran = r));
            const hash = p.hashCaption;
            const hashSebelum = hash ? sedangDibaca.get(hash) : undefined;
            let lepasHash: (() => void) | null = null;
            let janjiHash: Promise<void> | null = null;
            if (hash) {
              janjiHash = new Promise<void>((r) => (lepasHash = r));
              sedangDibaca.set(hash, janjiHash);
            }
            return { p, giliranSebelum, lepasGiliran, hash, hashSebelum, lepasHash, janjiHash };
          }).catch((e: unknown) => {
            dipesan--;
            throw e;
          });
          if (!k) {
            dipesan--;
            break;
          }
          const { p, giliranSebelum, lepasGiliran, hash, hashSebelum, lepasHash, janjiHash } = k;
          try {
            if (hashSebelum) await hashSebelum;
            const kembar = await a.kembarHash(p.hashCaption, p.kode);
            if (kembar) {
              const hasil: HasilPos =
                kembar.hasil === 'BUKAN_LOMBA' || kembar.hasil === 'TENGGAT_LEWAT'
                  ? kembar.hasil
                  : 'REPOST';
              await a.selesaikan(p.kode, hasil, kembar.lombaId, false);
              hitung(hasil);
              continue;
            }
            const e = await d.ekstrakPos(
              {
                akun: p.akun,
                waktu: p.waktu,
                permalink: p.permalink,
                caption: p.caption,
                gambar: p.gambar,
              },
              hariIni,
              // Postingan lain yang sedang dibaca masing-masing memegang 1 panggilan dari anggaran.
              {
                sisaAi: Math.max(1, konfig.maksAi - pakai.ai - (dipesan - 1)),
                ambang: konfig.ambangKeyakinan,
              },
            );
            pakai.ai += e.panggilanAi;
            if (e.pakaiVisi) pakai.visi++;
            if (e.hasil === 'GAGAL_AI') {
              pakai.gagalAi++;
              await a.gagalkan(p.kode, 'AI tidak tersedia.');
              hitung('GAGAL');
              // Anggaran habis (tanpa panggilan) atau AI mati beruntun: jangan menghabiskan percobaan postingan lain.
              if (e.panggilanAi === 0 || ++gagalBeruntun >= GAGAL_AI_BERUNTUN) {
                berhenti = true;
                break;
              }
              continue;
            }
            gagalBeruntun = 0;
            if (e.hasil === 'TUNDA') {
              await a.gagalkan(p.kode, 'Menunggu anggaran AI untuk membaca poster.');
              berhenti = true; // anggaran AI jalan ini habis
              break;
            }
            if (e.hasil === 'GAGAL_POSTER') {
              await a.gagalkan(
                p.kode,
                'Poster tidak bisa dibuka (tautan media kedaluwarsa). Buka postingannya lalu pakai "Dari poster / link".',
                true,
              );
              hitung('GAGAL');
              continue;
            }
            if (e.hasil !== 'LOMBA') {
              await a.selesaikan(p.kode, 'BUKAN_LOMBA', null, e.pakaiVisi);
              hitung('BUKAN_LOMBA');
              continue;
            }
            if (e.draf.tenggat && e.draf.tenggat < hariIni) {
              await a.selesaikan(p.kode, 'TENGGAT_LEWAT', null, e.pakaiVisi);
              hitung('TENGGAT_LEWAT');
              continue;
            }
            const draf = e.draf;
            const jenis = e.jenis;
            await giliranSebelum;
            await (async () => {
              const calon = calonDari(draf);
              const kep = putuskan(calon, lomba.ada);
              const lombaId = await d.lomba.simpan(lomba.periodeId, kep, draf, jenis, {
                akun: p.akun,
                permalink: p.permalink,
                kode: p.kode,
              });
              const hasil: HasilPos =
                kep.hasil === 'LOMBA_BARU' && !lombaId ? 'DUPLIKAT' : kep.hasil;
              if (kep.hasil === 'LOMBA_BARU' && lombaId)
                lomba.ada.push({
                  id: lombaId,
                  nama: calon.nama,
                  penyelenggara: calon.penyelenggara,
                  edisi: calon.edisi,
                  buka_daftar: calon.buka_daftar,
                  tenggat: calon.tenggat,
                  status: 'KANDIDAT_AI',
                  kosong: KOLOM_DETAIL.filter((k) => !draf[k]),
                });
              if (kep.hasil === 'PERPANJANG') {
                const l = lomba.ada.find((x) => x.id === kep.lombaId);
                if (l) l.tenggat = calon.tenggat;
              }
              await a.selesaikan(p.kode, hasil, lombaId, e.pakaiVisi);
              hitung(hasil);
            })();
          } catch (err) {
            await a.gagalkan(p.kode, err instanceof Error ? err.message : String(err));
            hitung('GAGAL');
          } finally {
            if (hash && lepasHash) {
              if (sedangDibaca.get(hash) === janjiHash) sedangDibaca.delete(hash);
              (lepasHash as () => void)();
            }
            // Giliran dilepas setelah postingan sebelumnya selesai memutuskan, agar urutan tetap terjaga.
            void giliranSebelum.then(lepasGiliran);
            dipesan--;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, konfig.paralel) }, () => pekerja()));
    }
  } catch (err) {
    r.galat = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    throw err;
  } finally {
    r.ai = pakai.ai;
    r.visi = pakai.visi;
    r.durasiMs = terpakai();
    await a.catatPemakaian(hariIni, pakai).catch(() => undefined);
    await a.lepasKunci(r, ambilOk);
  }

  console.warn(
    `[ig] ${o.pemicu} ${r.akun.map((x) => `akun=${x.username} diambil=${x.diambil} masuk=${x.masuk}${x.galat ? ' galat' : ''}`).join(' | ') || 'tanpa ambil'}` +
      ` diproses=${JSON.stringify(r.diproses)} ai=${r.ai} visi=${r.visi} meta=${r.pakaiMeta ?? '-'}% jeda=${r.jeda ?? '-'} ${r.durasiMs}ms`,
  );
  return r;
}
