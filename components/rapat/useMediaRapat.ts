'use client';

/**
 * useMediaRapat — media Rapat Daring lewat Cloudflare Realtime SFU (ADR-084).
 *
 * Satu RTCPeerConnection (`max-bundle`). Trek lokal terbit saat pertama dinyalakan (izin perangkat diminta saat itu,
 * bukan saat masuk): `audio`, `video` (simulcast h/l), `layar`. Mematikan mic = `enabled=false`; mematikan kamera/layar
 * = `replaceTrack(null)` supaya lampu kamera padam tanpa renegosiasi. Trek remote ditarik/dilepas mengikuti
 * `rencanaTarik` (audio semua, video hanya halaman aktif). Semua operasi SFU diantrekan satu per satu.
 * Sesi SFU + RTCPeerConnection dibuat saat PERTAMA dibutuhkan (terbit atau tarik), bukan saat masuk: sesi Cloudflare
 * yang tidak segera tersambung dianggap putus (410 "Session appears to be disconnected"), sehingga peserta yang masuk
 * tanpa kamera/mic lalu menarik trek orang lain akan ditolak.
 * Mode palsu (`RAPAT_SFU=palsu`): tidak ada koneksi; tombol hanya mengubah status perangkat.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { hasilTarik, kunciTrek, rencanaTarik, type TrekJawabanSfu } from '@/lib/rapat/aturan';
import type { PesertaRapat, TrekPeserta } from '@/lib/rapat/skema';

import type { AksiMasukan } from './useSaluranRapat';

const SIMULCAST: RTCRtpEncodingParameters[] = [
  { rid: 'h', maxBitrate: 900_000 },
  { rid: 'l', scaleResolutionDownBy: 4, maxBitrate: 150_000 },
];
const VIDEO: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } };

type JawabanSfu = {
  sessionId?: string;
  iceServers?: RTCIceServer[];
  sessionDescription?: RTCSessionDescriptionInit;
  requiresImmediateRenegotiation?: boolean;
  tracks?: TrekJawabanSfu[];
};

export interface MediaRapat {
  aliranLokal: MediaStream | null;
  aliranLayar: MediaStream | null;
  aliranRemote: Map<string, MediaStream>;
  mic: boolean;
  kamera: boolean;
  layar: boolean;
  setMic: (nyala: boolean) => void;
  setKamera: (nyala: boolean) => void;
  bagiLayar: (nyala: boolean) => void;
  galatPerangkat: string | null;
  palsu: boolean;
}

export function useMediaRapat(
  kode: string,
  o: {
    aktif: boolean;
    palsu: boolean;
    saya: PesertaRapat | undefined;
    peserta: PesertaRapat[];
    halaman: number;
    kirim: (aksi: AksiMasukan) => Promise<boolean>;
    awal: { mic: boolean; kamera: boolean };
  },
): MediaRapat {
  const { aktif, palsu, saya, peserta, halaman, kirim } = o;
  const [mic, setMicState] = useState(false);
  const [kamera, setKameraState] = useState(false);
  const [layar, setLayarState] = useState(false);
  const [aliranLokal, setAliranLokal] = useState<MediaStream | null>(null);
  const [aliranLayar, setAliranLayar] = useState<MediaStream | null>(null);
  const [aliranRemote, setAliranRemote] = useState<Map<string, MediaStream>>(() => new Map());
  const [galatPerangkat, setGalatPerangkat] = useState<string | null>(null);
  const [siapSfu, setSiapSfu] = useState(false);

  const pc = useRef<RTCPeerConnection | null>(null);
  const sesi = useRef<string | null>(null);
  const antrean = useRef<Promise<unknown>>(Promise.resolve());
  const pengirim = useRef<Partial<Record<'audio' | 'video' | 'layar', RTCRtpSender>>>({});
  const terbit = useRef<TrekPeserta[]>([]);
  const midKunci = useRef(new Map<string, string>());
  const ditarik = useRef(new Set<string>());
  const status = useRef({ mic: false, kamera: false, layar: false });
  const awalDipakai = useRef(false);
  /** Naik setiap koneksi dibongkar; operasi yang dimulai pada generasi lama tidak boleh memasang koneksi baru. */
  const generasi = useRef(0);
  const kirimRef = useRef(kirim);
  kirimRef.current = kirim;

  const sfu = useCallback(
    async (op: unknown): Promise<JawabanSfu> => {
      const r = await fetch(`/api/rapat/${kode}/sfu`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(op),
      });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; data?: JawabanSfu; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok || !j.data) throw new Error(j?.error?.message ?? 'Server video menolak permintaan.');
      return j.data;
    },
    [kode],
  );

  /** Jalankan operasi SFU berurutan; kegagalan satu operasi tidak menghentikan antrean. */
  const antre = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const jalan = antrean.current.then(fn, fn);
    antrean.current = jalan.catch(() => undefined);
    return jalan;
  }, []);

  const umumkan = useCallback(async () => {
    const s = status.current;
    await kirimRef.current({ jenis: 'perangkat', mic: s.mic, kamera: s.kamera, layar: s.layar });
  }, []);

  // ---- Sesi & koneksi -------------------------------------------------------------------------------------------
  /** Buat sesi SFU + koneksi bila belum ada. Dipanggil di dalam `antre`, tepat sebelum terbit/tarik pertama. */
  const pastikanKoneksi = useCallback(async (): Promise<RTCPeerConnection> => {
    if (pc.current && sesi.current) return pc.current;
    const gen = generasi.current;
    const d = await sfu({ op: 'sesi' });
    if (gen !== generasi.current) throw new Error('Koneksi media sudah dibongkar.');
    if (!d.sessionId) throw new Error('Server video tidak memberi sesi.');
    const peta = midKunci.current;
    const koneksi = new RTCPeerConnection({ iceServers: d.iceServers ?? [], bundlePolicy: 'max-bundle' });
    koneksi.ontrack = (e) => {
      const kunci = e.transceiver.mid ? peta.get(e.transceiver.mid) : undefined;
      if (!kunci) return;
      setAliranRemote((m) => new Map(m).set(kunci, new MediaStream([e.track])));
    };
    pc.current = koneksi;
    sesi.current = d.sessionId;
    return koneksi;
  }, [sfu]);

  useEffect(() => {
    if (!aktif || palsu) return;
    const ditarikSaatIni = ditarik.current;
    const peta = midKunci.current;
    setSiapSfu(true);
    return () => {
      generasi.current += 1;
      for (const s of Object.values(pengirim.current)) s?.track?.stop();
      pc.current?.close();
      pc.current = null;
      sesi.current = null;
      pengirim.current = {};
      terbit.current = [];
      peta.clear();
      ditarikSaatIni.clear();
      setSiapSfu(false);
      setAliranRemote(new Map());
      setAliranLokal(null);
      setAliranLayar(null);
      status.current = { mic: false, kamera: false, layar: false };
      setMicState(false);
      setKameraState(false);
      setLayarState(false);
      awalDipakai.current = false;
    };
  }, [aktif, palsu]);

  /** Terbitkan trek lokal baru ke SFU, lalu umumkan daftar trek ke peserta lain. */
  const terbitkan = useCallback(
    (nama: 'audio' | 'video' | 'layar', track: MediaStreamTrack) =>
      antre(async () => {
        const k = await pastikanKoneksi();
        const tr = k.addTransceiver(track, { direction: 'sendonly', ...(nama === 'video' ? { sendEncodings: SIMULCAST } : {}) });
        const tawar = await k.createOffer();
        await k.setLocalDescription(tawar);
        const d = await sfu({ op: 'trek', sdp: tawar.sdp, trek: [{ lokasi: 'lokal', mid: tr.mid, nama }] });
        if (d.sessionDescription) await k.setRemoteDescription(d.sessionDescription);
        pengirim.current[nama] = tr.sender;
        terbit.current = [
          ...terbit.current.filter((t) => t.nama !== nama),
          { nama, jenis: nama, ...(nama === 'video' ? { rid: ['h', 'l'] } : {}) },
        ];
        const idSesi = sesi.current;
        if (!idSesi) throw new Error('Koneksi media sudah dibongkar.');
        await kirimRef.current({ jenis: 'trek', sesi_sfu: idSesi, trek: terbit.current });
      }),
    [antre, sfu, pastikanKoneksi],
  );

  const minta = useCallback(async (jenis: 'audio' | 'video'): Promise<MediaStreamTrack | null> => {
    try {
      const s = await navigator.mediaDevices.getUserMedia(jenis === 'audio' ? { audio: { echoCancellation: true, noiseSuppression: true } } : { video: VIDEO });
      setGalatPerangkat(null);
      return s.getTracks()[0] ?? null;
    } catch {
      setGalatPerangkat(
        jenis === 'audio'
          ? 'Mikrofon tidak bisa dipakai (izin ditolak atau tidak ada). Anda tetap bisa mendengar dan chat.'
          : 'Kamera tidak bisa dipakai (izin ditolak atau tidak ada).',
      );
      return null;
    }
  }, []);

  const setMic = useCallback(
    (nyala: boolean) => {
      void (async () => {
        if (!palsu && nyala) {
          const ada = pengirim.current.audio?.track;
          if (ada) ada.enabled = true;
          else {
            const t = await minta('audio');
            if (!t) return;
            try {
              await terbitkan('audio', t);
            } catch {
              t.stop();
              return setGalatPerangkat('Mikrofon belum tersambung ke server video. Coba lagi.');
            }
          }
        } else if (!palsu) {
          const t = pengirim.current.audio?.track;
          if (t) t.enabled = false;
        }
        status.current.mic = nyala;
        setMicState(nyala);
        await umumkan();
      })();
    },
    [palsu, minta, terbitkan, umumkan],
  );

  const setKamera = useCallback(
    (nyala: boolean) => {
      void (async () => {
        if (!palsu && nyala) {
          const t = await minta('video');
          if (!t) return;
          const s = pengirim.current.video;
          try {
            if (s) await s.replaceTrack(t);
            else await terbitkan('video', t);
          } catch {
            t.stop();
            return setGalatPerangkat('Kamera belum tersambung ke server video. Coba lagi.');
          }
          setAliranLokal(new MediaStream([t]));
        } else if (!palsu) {
          const s = pengirim.current.video;
          s?.track?.stop();
          await s?.replaceTrack(null);
          setAliranLokal(null);
        }
        status.current.kamera = nyala;
        setKameraState(nyala);
        await umumkan();
      })();
    },
    [palsu, minta, terbitkan, umumkan],
  );

  const bagiLayar = useCallback(
    (nyala: boolean) => {
      void (async () => {
        const berhenti = async () => {
          const s = pengirim.current.layar;
          s?.track?.stop();
          await s?.replaceTrack(null).catch(() => undefined);
          setAliranLayar(null);
          status.current.layar = false;
          setLayarState(false);
          await umumkan();
        };
        if (!nyala) return berhenti();
        if (!palsu) {
          let t: MediaStreamTrack | undefined;
          try {
            t = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15 } }, audio: false })).getVideoTracks()[0];
          } catch {
            return; // Pengguna membatalkan pemilih layar.
          }
          if (!t) return;
          t.contentHint = 'detail';
          t.addEventListener('ended', () => void berhenti());
          const s = pengirim.current.layar;
          try {
            if (s) await s.replaceTrack(t);
            else await terbitkan('layar', t);
          } catch {
            t.stop();
            return setGalatPerangkat('Layar belum tersambung ke server video. Coba lagi.');
          }
          setAliranLayar(new MediaStream([t]));
        }
        status.current.layar = true;
        setLayarState(true);
        await umumkan();
      })();
    },
    [palsu, terbitkan, umumkan],
  );

  // ---- Pilihan awal dari pratinjau -----------------------------------------------------------------------------
  useEffect(() => {
    if (!aktif || awalDipakai.current || (!palsu && !siapSfu)) return;
    awalDipakai.current = true;
    if (o.awal.mic) setMic(true);
    if (o.awal.kamera) setKamera(true);
  }, [aktif, palsu, siapSfu, o.awal.mic, o.awal.kamera, setMic, setKamera]);

  // ---- Dibisukan host: matikan mic sekali per cap waktu baru ----------------------------------------------------
  const bisuTerakhir = useRef<string | null | undefined>(undefined);
  const dibisukan = saya?.dibisukan_pada ?? null;
  useEffect(() => {
    if (!saya) return;
    if (bisuTerakhir.current === undefined) {
      bisuTerakhir.current = dibisukan;
      return;
    }
    if (dibisukan && dibisukan !== bisuTerakhir.current && status.current.mic) setMic(false);
    bisuTerakhir.current = dibisukan;
  }, [saya, dibisukan, setMic]);

  // ---- Tarik/lepas trek remote mengikuti rencana ---------------------------------------------------------------
  useEffect(() => {
    if (palsu || !siapSfu || !saya) return;
    const { tarik, lepas } = rencanaTarik({ saya: saya.id, peserta, halaman, sorot: null, sudah: [...ditarik.current] });
    const baru = tarik.filter((t) => !ditarik.current.has(kunciTrek(t)));
    if (!baru.length && !lepas.length) return;
    for (const t of baru) ditarik.current.add(kunciTrek(t));
    for (const k of lepas) ditarik.current.delete(k);

    if (lepas.length) {
      void antre(async () => {
        const k = pc.current;
        if (!k) return;
        const mids = [...midKunci.current].filter(([, kunci]) => lepas.includes(kunci)).map(([mid]) => mid);
        for (const tr of k.getTransceivers()) if (tr.mid && mids.includes(tr.mid)) tr.direction = 'inactive';
        for (const mid of mids) midKunci.current.delete(mid);
        setAliranRemote((m) => {
          const salin = new Map(m);
          for (const kunci of lepas) salin.delete(kunci);
          return salin;
        });
        if (!mids.length) return;
        const tawar = await k.createOffer();
        await k.setLocalDescription(tawar);
        const d = await sfu({ op: 'tutup', sdp: tawar.sdp, mid: mids });
        if (d.sessionDescription) await k.setRemoteDescription(d.sessionDescription);
      }).catch(() => undefined);
    }

    if (baru.length) {
      void antre(async () => {
        const k = await pastikanKoneksi();
        const d = await sfu({ op: 'trek', trek: baru.map((t) => ({ lokasi: 'remote', sesi: t.sesi, nama: t.nama, ...(t.rid ? { rid: t.rid } : {}) })) });
        const h = hasilTarik(baru, d.tracks ?? []);
        for (const [mid, kunci] of h.peta) midKunci.current.set(mid, kunci);
        for (const kunci of h.gagal) ditarik.current.delete(kunci);
        if (d.requiresImmediateRenegotiation && d.sessionDescription) {
          await k.setRemoteDescription(d.sessionDescription);
          const jawab = await k.createAnswer();
          await k.setLocalDescription(jawab);
          await sfu({ op: 'renegosiasi', sdp: jawab.sdp });
        }
      }).catch(() => {
        // Gagal menarik: lupakan supaya dicoba lagi pada pembaruan berikutnya.
        for (const t of baru) ditarik.current.delete(kunciTrek(t));
      });
    }
  }, [palsu, siapSfu, saya, peserta, halaman, antre, sfu, pastikanKoneksi]);

  return { aliranLokal, aliranLayar, aliranRemote, mic, kamera, layar, setMic, setKamera, bagiLayar, galatPerangkat, palsu };
}
