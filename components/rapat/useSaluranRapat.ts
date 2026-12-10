'use client';

/**
 * useSaluranRapat — saluran sinyal Rapat Daring (ADR-084): cek berkala `GET /api/rapat/[kode]/keadaan` dan kirim aksi.
 *
 * Menggabungkan perubahan sejak kursor: daftar peserta/voting diganti bila server mengirimnya (tidak null), pesan
 * ditambahkan unik per id (maks 500 di memori). Jeda mengikuti `jeda_ms` dari server, 8 detik saat tab tersembunyi.
 * Berhenti saat rapat selesai, pemanggil ditolak/keluar, atau ditolak server. `putaran` > 0 menyalakan saluran; nilai baru
 * (mis. setelah masuk lagi) memulai ulang dari kursor kosong. Bentuk hasil (`SaluranRapat`) adalah titik ganti ke WebSocket.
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
  kirim: (aksi: AksiMasukan) => Promise<boolean>;
}

type Jawaban = { ok?: boolean; data?: KeadaanRapat; error?: { message?: string } } | null;

export function useSaluranRapat(kode: string, putaran: number): SaluranRapat {
  const [keadaan, setKeadaan] = useState<KeadaanRapat | null>(null);
  const [peserta, setPeserta] = useState<PesertaRapat[]>([]);
  const [pesan, setPesan] = useState<PesanRapat[]>([]);
  const [voting, setVoting] = useState<VotingRapat[]>([]);
  const [galat, setGalat] = useState<string | null>(null);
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

    const cek = async () => {
      if (berhenti) return;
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
          lanjut = j.data.rapat.status === 'AKTIF' && (j.data.saya.status === 'MASUK' || j.data.saya.status === 'LOBI');
        } else if (r.status === 401 || r.status === 403 || r.status === 404 || r.status === 410) {
          setGalat(j?.error?.message ?? 'Rapat tidak dapat dibuka.');
          lanjut = false;
        } else {
          setGalat('Koneksi ke rapat terganggu. Mencoba lagi…');
        }
      } catch {
        setGalat('Koneksi ke rapat terganggu. Mencoba lagi…');
      }
      if (berhenti || !lanjut) return;
      const jeda = document.hidden ? JEDA_TERSEMBUNYI_MS : (terakhir.current?.rapat.jeda_ms ?? 2500);
      pemicu = setTimeout(() => void cek(), jeda);
    };

    void cek();
    return () => {
      berhenti = true;
      clearTimeout(pemicu);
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

  return { keadaan, peserta, pesan, voting, galat, kirim };
}
