'use client';

/**
 * useSaluranRapat — saluran sinyal Rapat Daring (ADR-084): cek berkala `GET /api/rapat/[kode]/keadaan` dan kirim aksi.
 *
 * Menggabungkan perubahan sejak kursor: daftar peserta/voting diganti bila server mengirimnya (tidak null), pesan
 * ditambahkan unik per id (maks 500 di memori). Jeda mengikuti `jeda_ms` dari server, 8 detik saat tab tersembunyi.
 * Berhenti saat rapat selesai, pemanggil ditolak/keluar, atau ditolak server. `putaran` > 0 menyalakan saluran; nilai baru
 * (mis. setelah masuk lagi) memulai ulang dari kursor kosong. Bentuk hasil (`SaluranRapat`) adalah titik ganti ke WebSocket.
 * Saat jaringan kembali (`online`) atau tab kembali terlihat, cek dilakukan segera (tidak menunggu jeda). `terputus` naik
 * setelah 2 cek gagal berturut-turut, untuk indikator "koneksi ke rapat terputus".
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';

import type { KeadaanRapat, PesanRapat, PesertaRapat, SkemaAksi, VotingRapat } from '@/lib/rapat/skema';

const JEDA_TERSEMBUNYI_MS = 8000;
const MAKS_PESAN = 500;

export type AksiMasukan = z.input<typeof SkemaAksi>;

export interface SaluranRapat {
  keadaan: KeadaanRapat | null;
  peserta: PesertaRapat[];
  pesan: PesanRapat[];
  voting: VotingRapat[];
  galat: string | null;
  /** Cek berkala gagal ≥ 2 kali berturut-turut (jaringan putus atau server tidak menjawab). */
  terputus: boolean;
  kirim: (aksi: AksiMasukan) => Promise<boolean>;
}

type Jawaban = { ok?: boolean; data?: KeadaanRapat; error?: { message?: string } } | null;

export function useSaluranRapat(kode: string, putaran: number): SaluranRapat {
  const [keadaan, setKeadaan] = useState<KeadaanRapat | null>(null);
  const [peserta, setPeserta] = useState<PesertaRapat[]>([]);
  const [pesan, setPesan] = useState<PesanRapat[]>([]);
  const [voting, setVoting] = useState<VotingRapat[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
  const [gagalBeruntun, setGagalBeruntun] = useState(0);
  const kursor = useRef<string | null>(null);
  const terakhir = useRef<KeadaanRapat | null>(null);

  const terapkan = useCallback((k: KeadaanRapat) => {
    kursor.current = k.kursor;
    terakhir.current = k;
    setKeadaan(k);
    if (k.peserta) setPeserta(k.peserta);
    if (k.voting) setVoting(k.voting);
    if (k.pesan.length) {
      setPesan((lama) => {
        const ada = new Set(lama.map((m) => m.id));
        return [...lama, ...k.pesan.filter((m) => !ada.has(m.id))].slice(-MAKS_PESAN);
      });
    }
  }, []);

  useEffect(() => {
    if (putaran <= 0) return;
    let berhenti = false;
    kursor.current = null;
    let pemicu: ReturnType<typeof setTimeout> | undefined;
    let sedang = false;
    // Status KELUAR bisa terbaca sesaat sebelum rapat SELESAI ikut terbaca (dua pernyataan, READ COMMITTED). Cek
    // beberapa kali lagi supaya peserta melihat "Rapat telah berakhir", bukan "Anda sudah keluar".
    let sisaCekKeluar = 2;
    setGagalBeruntun(0);

    const cek = async () => {
      if (berhenti || sedang) return;
      sedang = true;
      clearTimeout(pemicu);
      let lanjut = true;
      try {
        const q = new URLSearchParams();
        if (kursor.current) q.set('kursor', kursor.current);
        if (document.hidden) q.set('tersembunyi', '1');
        const r = await fetch(`/api/rapat/${kode}/keadaan?${q.toString()}`, { cache: 'no-store' });
        const j = (await r.json().catch(() => null)) as Jawaban;
        if (r.ok && j?.ok && j.data) {
          terapkan(j.data);
          setGalat(null);
          setGagalBeruntun(0);
          const st = j.data.saya.status;
          if (st === 'MASUK' || st === 'LOBI') sisaCekKeluar = 2;
          lanjut = j.data.rapat.status === 'AKTIF' && (st === 'MASUK' || st === 'LOBI' || (st === 'KELUAR' && sisaCekKeluar-- > 0));
        } else if (r.status === 401 || r.status === 403 || r.status === 404 || r.status === 410) {
          setGalat(j?.error?.message ?? 'Rapat tidak dapat dibuka.');
          lanjut = false;
        } else {
          setGalat('Koneksi ke rapat terganggu. Mencoba lagi…');
          setGagalBeruntun((n) => n + 1);
        }
      } catch {
        setGalat('Koneksi ke rapat terganggu. Mencoba lagi…');
        setGagalBeruntun((n) => n + 1);
      }
      sedang = false;
      if (!lanjut) berhenti = true;
      if (berhenti) return;
      const jeda = document.hidden ? JEDA_TERSEMBUNYI_MS : (terakhir.current?.rapat.jeda_ms ?? 2500);
      pemicu = setTimeout(() => void cek(), jeda);
    };

    const segera = () => {
      if (!document.hidden) void cek();
    };
    void cek();
    window.addEventListener('online', segera);
    document.addEventListener('visibilitychange', segera);
    return () => {
      berhenti = true;
      clearTimeout(pemicu);
      window.removeEventListener('online', segera);
      document.removeEventListener('visibilitychange', segera);
    };
  }, [putaran, kode, terapkan]);

  const kirim = useCallback(
    async (aksi: AksiMasukan) => {
      try {
        const r = await fetch(`/api/rapat/${kode}/aksi`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ aksi, kursor: kursor.current }),
        });
        const j = (await r.json().catch(() => null)) as Jawaban;
        if (r.ok && j?.ok && j.data) {
          terapkan(j.data);
          return true;
        }
        setGalat(j?.error?.message ?? 'Aksi belum berhasil. Coba lagi.');
        return false;
      } catch {
        setGalat('Tidak dapat terhubung ke server. Periksa koneksi.');
        return false;
      }
    },
    [kode, terapkan],
  );

  return { keadaan, peserta, pesan, voting, galat, terputus: gagalBeruntun >= 2, kirim };
}
