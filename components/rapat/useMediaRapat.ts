'use client';

/**
 * useMediaRapat — media Rapat Daring lewat Cloudflare Realtime SFU (ADR-084).
 *
 * Satu RTCPeerConnection (`max-bundle`). Trek lokal terbit saat pertama dinyalakan (izin perangkat diminta saat itu,
 * bukan saat masuk): `audio`, `video` (simulcast h/l), `layar`. Mematikan mic = `enabled=false`; mematikan kamera/layar
 * = `replaceTrack(null)` supaya lampu kamera padam tanpa renegosiasi. Trek remote ditarik/dilepas mengikuti
 * `rencanaTarik`. Semua operasi SFU diantrekan satu per satu.
 * Sesi SFU + RTCPeerConnection dibuat saat PERTAMA dibutuhkan (terbit atau tarik), bukan saat masuk: sesi Cloudflare
 * yang tidak segera tersambung dianggap putus (410 "Session appears to be disconnected").
 *
 * Kestabilan (rombak 2026-12-11):
 * - Koneksi `failed`, atau `disconnected` lebih dari 5 detik, atau tidak tersambung dalam 15 detik → koneksi dibangun
 *   ulang: sesi SFU baru, trek lokal yang masih hidup diterbitkan lagi, trek remote ditarik lagi. Jeda bertingkat
 *   (0, 1, 2, 4, 8, 15 dtk); setelah 6 kali pengguna diminta menekan "Sambungkan ulang". Peristiwa `online` mencoba segera.
 * - Trek remote yang gagal ditarik dicoba lagi tiap 3 detik (dulu menunggu perubahan daftar peserta, bisa tak pernah).
 * - Mikrofon/kamera yang terputus (`ended`: headset dicabut, Bluetooth berganti) diambil ulang otomatis lalu
 *   `replaceTrack`; mic yang `muted` oleh sistem dilaporkan (`micTersumbat`).
 * - Ganti perangkat (mic, kamera, speaker) di tengah rapat tanpa renegosiasi.
 * - Kualitas koneksi (RTT, paket hilang, jitter, jalur relay) dibaca dari `getStats()` tiap 2 detik; peserta yang
 *   sedang berbicara dibaca dari `getSynchronizationSources()` (tanpa AudioContext).
 * Mode palsu (`RAPAT_SFU=palsu`): tidak ada koneksi; tombol hanya mengubah status perangkat.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { hasilTarik, kunciTrek, rencanaTarik, type TrekJawabanSfu } from '@/lib/rapat/aturan';
import {
  BATAS_MENYAMBUNG_MS,
  JEDA_TARIK_ULANG_MS,
  jedaSambungUlangMs,
  type KualitasKoneksi,
  MAKS_SAMBUNG_ULANG,
  nilaiKualitas,
  persenHilang,
  pesanGalatPerangkat,
  ringkasStatistik,
  TENGGANG_TERSENDAT_MS,
} from '@/lib/rapat/koneksi';
import type { PesertaRapat, TrekPeserta } from '@/lib/rapat/skema';

import type { AksiMasukan } from './useSaluranRapat';

const SIMULCAST: RTCRtpEncodingParameters[] = [
  { rid: 'h', maxBitrate: 900_000 },
  { rid: 'l', scaleResolutionDownBy: 4, maxBitrate: 150_000 },
];
const VIDEO: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } };
const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const AMBANG_BICARA = 0.04;

type NamaTrek = 'audio' | 'video' | 'layar';

type JawabanSfu = {
  sessionId?: string;
  iceServers?: RTCIceServer[];
  sessionDescription?: RTCSessionDescriptionInit;
  requiresImmediateRenegotiation?: boolean;
  tracks?: TrekJawabanSfu[];
};

/** Operasi yang dimulai sebelum koneksi dibongkar/dibangun ulang: dibatalkan tanpa dianggap galat. */
class OperasiBasi extends Error {
  constructor() {
    super('Koneksi media sudah dibongkar.');
  }
}

export type StatusKoneksi = 'diam' | 'menghubungkan' | 'tersambung' | 'tersendat' | 'menyambung-ulang' | 'gagal';

export interface InfoKoneksi {
  status: StatusKoneksi;
  kualitas: KualitasKoneksi | null;
  rttMs: number | null;
  hilangPersen: number | null;
  jalur: 'langsung' | 'relay' | null;
  percobaan: number;
}

export interface PilihanPerangkat {
  mic?: string;
  kamera?: string;
  speaker?: string;
}

export interface MediaRapat {
  aliranLokal: MediaStream | null;
  aliranLayar: MediaStream | null;
  aliranRemote: Map<string, MediaStream>;
  /** Trek mikrofon lokal (untuk meter suara), null bila belum pernah dinyalakan. */
  trekMic: MediaStreamTrack | null;
  mic: boolean;
  kamera: boolean;
  layar: boolean;
  setMic: (nyala: boolean) => void;
  setKamera: (nyala: boolean) => void;
  bagiLayar: (nyala: boolean) => void;
  galatPerangkat: string | null;
  hapusGalat: () => void;
  /** Mic menyala tetapi sistem operasi tidak memberi suara (dipakai aplikasi lain, tombol mute di headset). */
  micTersumbat: boolean;
  pemberitahuan: string | null;
  koneksi: InfoKoneksi;
  sambungUlang: () => void;
  /** Kunci `sesi_sfu` peserta yang sedang berbicara. */
  bicara: Set<string>;
  pilihan: PilihanPerangkat;
  gantiPerangkat: (jenis: keyof PilihanPerangkat, id: string) => Promise<void>;
  /** Kirim ulang status perangkat & daftar trek (setelah masuk lagi otomatis). */
  umumkanUlang: () => void;
  palsu: boolean;
}

const KONEKSI_AWAL: InfoKoneksi = { status: 'diam', kualitas: null, rttMs: null, hilangPersen: null, jalur: null, percobaan: 0 };

function samaHimpunan(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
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
    perangkatAwal: PilihanPerangkat;
  },
): MediaRapat {
  const { aktif, palsu, saya, peserta, halaman, kirim } = o;
  const [mic, setMicState] = useState(false);
  const [kamera, setKameraState] = useState(false);
  const [layar, setLayarState] = useState(false);
  const [aliranLokal, setAliranLokal] = useState<MediaStream | null>(null);
  const [aliranLayar, setAliranLayar] = useState<MediaStream | null>(null);
  const [aliranRemote, setAliranRemote] = useState<Map<string, MediaStream>>(() => new Map());
  const [trekMic, setTrekMic] = useState<MediaStreamTrack | null>(null);
  const [galatPerangkat, setGalatPerangkat] = useState<string | null>(null);
  const [micTersumbat, setMicTersumbat] = useState(false);
  const [pemberitahuan, setPemberitahuan] = useState<string | null>(null);
  const [siapSfu, setSiapSfu] = useState(false);
  const [koneksi, setKoneksi] = useState<InfoKoneksi>(KONEKSI_AWAL);
  const [bicara, setBicara] = useState<Set<string>>(() => new Set());
  const [pilihan, setPilihan] = useState<PilihanPerangkat>(o.perangkatAwal);
  /** Naik saat koneksi dibangun ulang atau tarik perlu diulang: menjalankan ulang efek tarik. */
  const [versiTarik, setVersiTarik] = useState(0);

  const pc = useRef<RTCPeerConnection | null>(null);
  const sesi = useRef<string | null>(null);
  const antrean = useRef<Promise<unknown>>(Promise.resolve());
  const pengirim = useRef<Partial<Record<NamaTrek, RTCRtpSender>>>({});
  /** Trek lokal yang SEHARUSNYA terbit (sumber kebenaran saat koneksi dibangun ulang). */
  const lokal = useRef<Partial<Record<NamaTrek, MediaStreamTrack>>>({});
  const terbit = useRef<TrekPeserta[]>([]);
  const midKunci = useRef(new Map<string, string>());
  const ditarik = useRef(new Set<string>());
  const status = useRef({ mic: false, kamera: false, layar: false });
  const pilihanRef = useRef<PilihanPerangkat>(o.perangkatAwal);
  const awalDipakai = useRef(false);
  /** Naik setiap koneksi dibongkar; operasi yang dimulai pada generasi lama tidak boleh memasang koneksi baru. */
  const generasi = useRef(0);
  const percobaan = useRef(0);
  /** Pembangunan ulang sudah dijadwalkan tetapi belum mulai: cegah penjadwalan ganda. */
  const sedangPulih = useRef(false);
  const statusKoneksi = useRef<StatusKoneksi>('diam');
  const pewaktu = useRef<{ tersendat?: ReturnType<typeof setTimeout>; sambung?: ReturnType<typeof setTimeout>; batas?: ReturnType<typeof setTimeout>; tarik?: ReturnType<typeof setTimeout> }>({});
  const aktifRef = useRef(false);
  const kirimRef = useRef(kirim);
  kirimRef.current = kirim;
  aktifRef.current = aktif && !palsu;

  const sfu = useCallback(
    async (op: unknown): Promise<JawabanSfu> => {
      const r = await fetch(`/api/rapat/${kode}/sfu`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(op),
        signal: AbortSignal.timeout(20_000),
      });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; data?: JawabanSfu; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok || !j.data) throw new Error(j?.error?.message ?? 'Server video menolak permintaan.');
      return j.data;
    },
    [kode],
  );

  /** Jalankan operasi SFU berurutan; operasi dari generasi koneksi lama dibatalkan (`OperasiBasi`). */
  const antre = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const gen = generasi.current;
    const jalan = antrean.current.then(
      () => (gen === generasi.current ? fn() : Promise.reject(new OperasiBasi())),
      () => (gen === generasi.current ? fn() : Promise.reject(new OperasiBasi())),
    );
    antrean.current = jalan.catch(() => undefined);
    return jalan;
  }, []);

  const umumkan = useCallback(async () => {
    const s = status.current;
    await kirimRef.current({ jenis: 'perangkat', mic: s.mic, kamera: s.kamera, layar: s.layar });
  }, []);

  const ubahKoneksi = useCallback((u: Partial<InfoKoneksi>) => {
    if (u.status) statusKoneksi.current = u.status;
    setKoneksi((k) => ({ ...k, ...u }));
  }, []);

  const bersihkanPewaktu = useCallback(() => {
    const p = pewaktu.current;
    clearTimeout(p.tersendat);
    clearTimeout(p.sambung);
    clearTimeout(p.batas);
    clearTimeout(p.tarik);
    pewaktu.current = {};
  }, []);

  /** Tutup koneksi tanpa menghentikan trek lokal (dipakai saat membangun ulang). */
  const bongkarKoneksi = useCallback(() => {
    generasi.current += 1;
    const k = pc.current;
    if (k) {
      k.onconnectionstatechange = null;
      k.oniceconnectionstatechange = null;
      k.ontrack = null;
      k.close();
    }
    pc.current = null;
    sesi.current = null;
    pengirim.current = {};
    terbit.current = [];
    midKunci.current.clear();
    ditarik.current.clear();
    setAliranRemote(new Map());
    setBicara(new Set());
  }, []);

  // ---- Sambung ulang --------------------------------------------------------------------------------------------
  const bangunUlangRef = useRef<() => void>(() => undefined);

  /** Jadwalkan pembangunan ulang koneksi dengan jeda bertingkat. `paksa` = dari tombol / peristiwa online. */
  const mulaiSambungUlang = useCallback(
    (paksa = false) => {
      if (!aktifRef.current) return;
      if (sedangPulih.current && !paksa) return;
      clearTimeout(pewaktu.current.tersendat);
      clearTimeout(pewaktu.current.batas);
      clearTimeout(pewaktu.current.sambung);
      if (paksa) percobaan.current = 0;
      if (percobaan.current >= MAKS_SAMBUNG_ULANG) {
        sedangPulih.current = false;
        ubahKoneksi({ status: 'gagal' });
        return;
      }
      sedangPulih.current = true;
      ubahKoneksi({ status: 'menyambung-ulang', percobaan: percobaan.current + 1 });
      pewaktu.current.sambung = setTimeout(() => bangunUlangRef.current(), jedaSambungUlangMs(percobaan.current));
    },
    [ubahKoneksi],
  );

  const pantauKeadaan = useCallback(
    (k: RTCPeerConnection) => {
      if (k !== pc.current) return;
      const st: string = k.connectionState ?? k.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        clearTimeout(pewaktu.current.tersendat);
        clearTimeout(pewaktu.current.batas);
        percobaan.current = 0;
        sedangPulih.current = false;
        ubahKoneksi({ status: 'tersambung', percobaan: 0 });
      } else if (st === 'disconnected') {
        ubahKoneksi({ status: 'tersendat' });
        clearTimeout(pewaktu.current.tersendat);
        pewaktu.current.tersendat = setTimeout(() => {
          const s = pc.current?.connectionState;
          if (pc.current === k && s !== 'connected') mulaiSambungUlang();
        }, TENGGANG_TERSENDAT_MS);
      } else if (st === 'failed') {
        mulaiSambungUlang();
      }
    },
    [mulaiSambungUlang, ubahKoneksi],
  );

  // ---- Sesi & koneksi -------------------------------------------------------------------------------------------
  /** Buat sesi SFU + koneksi bila belum ada. Dipanggil di dalam `antre`, tepat sebelum terbit/tarik pertama. */
  const pastikanKoneksi = useCallback(async (): Promise<RTCPeerConnection> => {
    if (pc.current && sesi.current) return pc.current;
    const gen = generasi.current;
    if (percobaan.current === 0) ubahKoneksi({ status: 'menghubungkan' });
    const d = await sfu({ op: 'sesi' });
    if (gen !== generasi.current) throw new OperasiBasi();
    if (!d.sessionId) throw new Error('Server video tidak memberi sesi.');
    const peta = midKunci.current;
    const k = new RTCPeerConnection({ iceServers: d.iceServers ?? [], bundlePolicy: 'max-bundle' });
    k.ontrack = (e) => {
      const kunci = e.transceiver.mid ? peta.get(e.transceiver.mid) : undefined;
      if (!kunci) return;
      setAliranRemote((m) => new Map(m).set(kunci, new MediaStream([e.track])));
    };
    k.onconnectionstatechange = () => pantauKeadaan(k);
    // Safari lama tidak punya connectionState; keadaan ICE cukup sebagai cadangan.
    if (!('connectionState' in k)) (k as RTCPeerConnection).oniceconnectionstatechange = () => pantauKeadaan(k);
    pc.current = k;
    sesi.current = d.sessionId;
    // Koneksi yang tidak pernah tersambung (UDP diblokir, TURN tidak terjangkau) jangan dibiarkan diam.
    clearTimeout(pewaktu.current.batas);
    pewaktu.current.batas = setTimeout(() => {
      if (pc.current === k && k.connectionState !== 'connected') mulaiSambungUlang();
    }, BATAS_MENYAMBUNG_MS);
    return k;
  }, [sfu, pantauKeadaan, mulaiSambungUlang, ubahKoneksi]);

  /** Tambah satu atau beberapa trek lokal ke koneksi dalam SATU tawaran SDP. Di dalam `antre`. */
  const terbitInti = useCallback(
    async (daftar: Array<[NamaTrek, MediaStreamTrack]>) => {
      const k = await pastikanKoneksi();
      const tr = daftar.map(
        ([nama, track]) =>
          [nama, k.addTransceiver(track, { direction: 'sendonly', ...(nama === 'video' ? { sendEncodings: SIMULCAST } : {}) })] as const,
      );
      const tawar = await k.createOffer();
      await k.setLocalDescription(tawar);
      const d = await sfu({ op: 'trek', sdp: tawar.sdp, trek: tr.map(([nama, t]) => ({ lokasi: 'lokal', mid: t.mid, nama })) });
      if (d.sessionDescription) await k.setRemoteDescription(d.sessionDescription);
      for (const [nama, t] of tr) {
        pengirim.current[nama] = t.sender;
        terbit.current = [
          ...terbit.current.filter((x) => x.nama !== nama),
          { nama, jenis: nama, ...(nama === 'video' ? { rid: ['h', 'l'] } : {}) },
        ];
      }
      const idSesi = sesi.current;
      if (!idSesi) throw new OperasiBasi();
      await kirimRef.current({ jenis: 'trek', sesi_sfu: idSesi, trek: terbit.current });
    },
    [sfu, pastikanKoneksi],
  );

  const terbitkan = useCallback(
    (nama: NamaTrek, track: MediaStreamTrack) => antre(() => terbitInti([[nama, track]])),
    [antre, terbitInti],
  );

  /** Bangun ulang: sesi baru, terbitkan lagi trek lokal yang hidup, lalu tarik ulang semua trek remote. */
  const bangunUlang = useCallback(() => {
    sedangPulih.current = false;
    if (!aktifRef.current) return;
    percobaan.current += 1;
    bongkarKoneksi();
    const daftar = (['audio', 'video', 'layar'] as const).flatMap((nama) => {
      const t = lokal.current[nama];
      return t && t.readyState === 'live' ? [[nama, t] as [NamaTrek, MediaStreamTrack]] : [];
    });
    void antre(async () => {
      if (daftar.length) await terbitInti(daftar);
      await umumkan();
    })
      .then(() => {
        if (!daftar.length) {
          // Tidak ada yang diterbitkan: koneksi dibuat lagi oleh tarik pertama (atau tetap diam bila tak ada apa pun).
          percobaan.current = 0;
          ubahKoneksi({ status: 'diam', percobaan: 0 });
        }
        setVersiTarik((v) => v + 1);
      })
      .catch((e: unknown) => {
        if (e instanceof OperasiBasi) return;
        mulaiSambungUlang();
      });
  }, [antre, bongkarKoneksi, terbitInti, umumkan, mulaiSambungUlang, ubahKoneksi]);
  bangunUlangRef.current = bangunUlang;

  const sambungUlang = useCallback(() => mulaiSambungUlang(true), [mulaiSambungUlang]);

  // ---- Siklus hidup -------------------------------------------------------------------------------------------
  useEffect(() => {
    if (!aktif || palsu) return;
    const ditarikSaatIni = ditarik.current;
    const peta = midKunci.current;
    setSiapSfu(true);
    const daring = () => {
      // Jaringan kembali: koneksi yang sedang pulih/gagal dicoba sekarang juga.
      const st = pc.current?.connectionState;
      const s = statusKoneksi.current;
      if (s === 'menyambung-ulang' || s === 'gagal' || st === 'failed' || st === 'disconnected') mulaiSambungUlang(true);
    };
    window.addEventListener('online', daring);
    return () => {
      window.removeEventListener('online', daring);
      generasi.current += 1;
      bersihkanPewaktu();
      for (const t of Object.values(lokal.current)) t?.stop();
      lokal.current = {};
      pc.current?.close();
      pc.current = null;
      sesi.current = null;
      pengirim.current = {};
      terbit.current = [];
      peta.clear();
      ditarikSaatIni.clear();
      sedangPulih.current = false;
      percobaan.current = 0;
      setSiapSfu(false);
      setAliranRemote(new Map());
      setAliranLokal(null);
      setAliranLayar(null);
      setTrekMic(null);
      setKoneksi(KONEKSI_AWAL);
      setBicara(new Set());
      status.current = { mic: false, kamera: false, layar: false };
      setMicState(false);
      setKameraState(false);
      setLayarState(false);
      awalDipakai.current = false;
    };
  }, [aktif, palsu, mulaiSambungUlang, bersihkanPewaktu]);

  // ---- Perangkat lokal ------------------------------------------------------------------------------------------
  /** Minta trek mic/kamera dari perangkat pilihan; bila perangkat itu hilang, pakai bawaan sistem. */
  const minta = useCallback(async (jenis: 'audio' | 'video', idPerangkat?: string): Promise<MediaStreamTrack> => {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('tidak didukung'), { name: 'TidakDidukung' });
    const dasar = jenis === 'audio' ? AUDIO : VIDEO;
    const id = idPerangkat ?? (jenis === 'audio' ? pilihanRef.current.mic : pilihanRef.current.kamera);
    const ambil = async (c: MediaTrackConstraints) => {
      const s = await navigator.mediaDevices.getUserMedia(jenis === 'audio' ? { audio: c } : { video: c });
      const t = s.getTracks()[0];
      if (!t) throw Object.assign(new Error('tanpa trek'), { name: 'NotFoundError' });
      return t;
    };
    if (!id) return ambil(dasar);
    try {
      return await ambil({ ...dasar, deviceId: { exact: id } });
    } catch (e) {
      const nama = (e as { name?: string }).name;
      if (nama !== 'OverconstrainedError' && nama !== 'NotFoundError') throw e;
      return ambil(dasar);
    }
  }, []);

  const pulihkanTrekRef = useRef<(nama: 'audio' | 'video', lama: MediaStreamTrack) => void>(() => undefined);

  /** Pasang penjaga: trek yang berakhir sendiri diambil ulang; mic yang dibisukan sistem dilaporkan. */
  const jaga = useCallback((nama: 'audio' | 'video', t: MediaStreamTrack) => {
    t.addEventListener('ended', () => pulihkanTrekRef.current(nama, t));
    if (nama === 'audio') {
      const cek = () => setMicTersumbat(lokal.current.audio === t && t.muted && t.enabled);
      t.addEventListener('mute', cek);
      t.addEventListener('unmute', cek);
    }
  }, []);

  const pasangTrek = useCallback(
    async (nama: 'audio' | 'video', baru: MediaStreamTrack) => {
      const lama = lokal.current[nama];
      if (nama === 'audio') baru.enabled = status.current.mic;
      lokal.current[nama] = baru;
      jaga(nama, baru);
      await pengirim.current[nama]?.replaceTrack(baru);
      if (lama && lama !== baru) lama.stop();
      if (nama === 'audio') {
        setTrekMic(baru);
        setMicTersumbat(false);
      } else setAliranLokal(new MediaStream([baru]));
    },
    [jaga],
  );

  pulihkanTrekRef.current = (nama, lama) => {
    if (lokal.current[nama] !== lama || !aktifRef.current) return;
    void (async () => {
      setPemberitahuan(nama === 'audio' ? 'Mikrofon terputus. Menyambungkan ulang…' : 'Kamera terputus. Menyambungkan ulang…');
      try {
        await pasangTrek(nama, await minta(nama));
        setPemberitahuan(nama === 'audio' ? 'Mikrofon tersambung lagi.' : 'Kamera tersambung lagi.');
      } catch (e) {
        setPemberitahuan(null);
        lokal.current[nama] = undefined;
        if (nama === 'audio') {
          status.current.mic = false;
          setMicState(false);
          setTrekMic(null);
        } else {
          status.current.kamera = false;
          setKameraState(false);
          setAliranLokal(null);
          await pengirim.current.video?.replaceTrack(null).catch(() => undefined);
        }
        setGalatPerangkat(pesanGalatPerangkat((e as { name?: string }).name, nama === 'audio' ? 'mic' : 'kamera'));
        await umumkan();
      }
    })();
  };

  useEffect(() => {
    if (!pemberitahuan) return;
    const t = setTimeout(() => setPemberitahuan(null), 5000);
    return () => clearTimeout(t);
  }, [pemberitahuan]);

  const setMic = useCallback(
    (nyala: boolean) => {
      void (async () => {
        if (!palsu && nyala) {
          const ada = lokal.current.audio;
          if (ada && ada.readyState === 'live') ada.enabled = true;
          else {
            let t: MediaStreamTrack;
            try {
              t = await minta('audio');
            } catch (e) {
              return setGalatPerangkat(pesanGalatPerangkat((e as { name?: string }).name, 'mic'));
            }
            lokal.current.audio = t;
            jaga('audio', t);
            setTrekMic(t);
            try {
              if (pengirim.current.audio) await pengirim.current.audio.replaceTrack(t);
              else await terbitkan('audio', t);
            } catch (e) {
              if (!(e instanceof OperasiBasi)) {
                // Trek tetap disimpan: pembangunan ulang koneksi berikutnya akan menerbitkannya.
                setGalatPerangkat('Mikrofon belum tersambung ke server video. Sedang dicoba lagi…');
                mulaiSambungUlang();
              }
            }
          }
          setGalatPerangkat(null);
        } else if (!palsu) {
          const t = lokal.current.audio;
          if (t) t.enabled = false;
          setMicTersumbat(false);
        }
        status.current.mic = nyala;
        setMicState(nyala);
        await umumkan();
      })();
    },
    [palsu, minta, jaga, terbitkan, umumkan, mulaiSambungUlang],
  );

  const setKamera = useCallback(
    (nyala: boolean) => {
      void (async () => {
        if (!palsu && nyala) {
          let t: MediaStreamTrack;
          try {
            t = await minta('video');
          } catch (e) {
            return setGalatPerangkat(pesanGalatPerangkat((e as { name?: string }).name, 'kamera'));
          }
          lokal.current.video = t;
          jaga('video', t);
          setAliranLokal(new MediaStream([t]));
          const s = pengirim.current.video;
          try {
            if (s) await s.replaceTrack(t);
            else await terbitkan('video', t);
          } catch (e) {
            if (!(e instanceof OperasiBasi)) {
              setGalatPerangkat('Kamera belum tersambung ke server video. Sedang dicoba lagi…');
              mulaiSambungUlang();
            }
          }
          setGalatPerangkat(null);
        } else if (!palsu) {
          const t = lokal.current.video;
          lokal.current.video = undefined;
          t?.stop();
          await pengirim.current.video?.replaceTrack(null).catch(() => undefined);
          setAliranLokal(null);
        }
        status.current.kamera = nyala;
        setKameraState(nyala);
        await umumkan();
      })();
    },
    [palsu, minta, jaga, terbitkan, umumkan, mulaiSambungUlang],
  );

  const bagiLayar = useCallback(
    (nyala: boolean) => {
      void (async () => {
        const berhenti = async () => {
          const t = lokal.current.layar;
          lokal.current.layar = undefined;
          t?.stop();
          await pengirim.current.layar?.replaceTrack(null).catch(() => undefined);
          setAliranLayar(null);
          status.current.layar = false;
          setLayarState(false);
          await umumkan();
        };
        if (!nyala) return berhenti();
        if (!palsu) {
          if (!navigator.mediaDevices?.getDisplayMedia) {
            return setGalatPerangkat('Peramban ini tidak bisa berbagi layar. Pakai Chrome atau Edge di laptop.');
          }
          let t: MediaStreamTrack | undefined;
          try {
            t = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15 } }, audio: false })).getVideoTracks()[0];
          } catch {
            return; // Pengguna membatalkan pemilih layar.
          }
          if (!t) return;
          t.contentHint = 'detail';
          const trek = t;
          trek.addEventListener('ended', () => {
            if (lokal.current.layar === trek) void berhenti();
          });
          lokal.current.layar = trek;
          setAliranLayar(new MediaStream([trek]));
          const s = pengirim.current.layar;
          try {
            if (s) await s.replaceTrack(trek);
            else await terbitkan('layar', trek);
          } catch (e) {
            if (!(e instanceof OperasiBasi)) {
              setGalatPerangkat('Layar belum tersambung ke server video. Sedang dicoba lagi…');
              mulaiSambungUlang();
            }
          }
        }
        status.current.layar = true;
        setLayarState(true);
        await umumkan();
      })();
    },
    [palsu, terbitkan, umumkan, mulaiSambungUlang],
  );

  const gantiPerangkat = useCallback(
    async (jenis: keyof PilihanPerangkat, id: string) => {
      pilihanRef.current = { ...pilihanRef.current, [jenis]: id };
      setPilihan(pilihanRef.current);
      if (palsu || jenis === 'speaker') return;
      const nama = jenis === 'mic' ? 'audio' : 'video';
      if (!lokal.current[nama]) return; // Dipakai saat perangkat dinyalakan nanti.
      try {
        await pasangTrek(nama, await minta(nama, id));
        setGalatPerangkat(null);
      } catch (e) {
        setGalatPerangkat(pesanGalatPerangkat((e as { name?: string }).name, jenis));
      }
    },
    [palsu, pasangTrek, minta],
  );

  const umumkanUlang = useCallback(() => {
    void (async () => {
      const idSesi = sesi.current;
      if (idSesi && terbit.current.length) await kirimRef.current({ jenis: 'trek', sesi_sfu: idSesi, trek: terbit.current });
      await umumkan();
    })();
  }, [umumkan]);

  // ---- Pilihan awal dari lobi ---------------------------------------------------------------------------------
  // Hook ini hidup sejak halaman dibuka; pilihan perangkat di lobi baru berlaku saat masuk.
  const perangkatAwal = o.perangkatAwal;
  useEffect(() => {
    if (aktif) return;
    pilihanRef.current = perangkatAwal;
    setPilihan(perangkatAwal);
  }, [aktif, perangkatAwal]);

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
    if (dibisukan && dibisukan !== bisuTerakhir.current && status.current.mic) {
      setMic(false);
      setPemberitahuan('Host membisukan mikrofon Anda.');
    }
    bisuTerakhir.current = dibisukan;
  }, [saya, dibisukan, setMic]);

  // ---- Tarik/lepas trek remote mengikuti rencana ---------------------------------------------------------------
  const jadwalTarikUlang = useCallback(() => {
    clearTimeout(pewaktu.current.tarik);
    pewaktu.current.tarik = setTimeout(() => setVersiTarik((v) => v + 1), JEDA_TARIK_ULANG_MS);
  }, []);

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
        // Trek pengirim yang belum aktif di SFU ditolak; coba lagi sebentar lagi, bukan menunggu daftar peserta berubah.
        if (h.gagal.length) jadwalTarikUlang();
      }).catch((e: unknown) => {
        if (e instanceof OperasiBasi) return;
        for (const t of baru) ditarik.current.delete(kunciTrek(t));
        jadwalTarikUlang();
      });
    }
  }, [palsu, siapSfu, saya, peserta, halaman, versiTarik, antre, sfu, pastikanKoneksi, jadwalTarikUlang]);

  // ---- Statistik: kualitas koneksi & siapa yang berbicara --------------------------------------------------------
  const sebelumnya = useRef<{ hilang: number; terima: number } | null>(null);
  useEffect(() => {
    if (palsu || !siapSfu) return;
    let jalan = true;
    const statistik = setInterval(() => {
      const k = pc.current;
      if (!k || k.connectionState !== 'connected') return;
      void k
        .getStats()
        .then((laporan) => {
          if (!jalan || k !== pc.current) return;
          const r = ringkasStatistik([...laporan.values()] as Array<Record<string, unknown>>);
          const hilangMasuk = persenHilang(sebelumnya.current, r.masuk);
          sebelumnya.current = r.masuk;
          const hilang = Math.max(hilangMasuk ?? 0, r.hilangKeluarPersen ?? 0);
          ubahKoneksi({
            rttMs: r.rttMs,
            hilangPersen: hilangMasuk === null && r.hilangKeluarPersen === null ? null : hilang,
            jalur: r.jalur,
            kualitas: nilaiKualitas({ rttMs: r.rttMs, hilangPersen: hilang, jitterMs: r.jitterMs }),
          });
        })
        .catch(() => undefined);
    }, 2000);
    const suara = setInterval(() => {
      const k = pc.current;
      const aktifBicara = new Set<string>();
      if (k) {
        for (const tr of k.getTransceivers()) {
          if (!tr.mid || tr.receiver.track.kind !== 'audio' || tr.direction === 'inactive') continue;
          const kunci = midKunci.current.get(tr.mid);
          if (!kunci) continue;
          const level = Math.max(0, ...(tr.receiver.getSynchronizationSources?.() ?? []).map((s) => s.audioLevel ?? 0));
          if (level > AMBANG_BICARA) aktifBicara.add(kunci.split('/')[0]!);
        }
      }
      setBicara((lama) => (samaHimpunan(lama, aktifBicara) ? lama : aktifBicara));
    }, 300);
    return () => {
      jalan = false;
      clearInterval(statistik);
      clearInterval(suara);
      sebelumnya.current = null;
    };
  }, [palsu, siapSfu, ubahKoneksi]);

  const hapusGalat = useCallback(() => setGalatPerangkat(null), []);

  return {
    aliranLokal,
    aliranLayar,
    aliranRemote,
    trekMic,
    mic,
    kamera,
    layar,
    setMic,
    setKamera,
    bagiLayar,
    galatPerangkat,
    hapusGalat,
    micTersumbat,
    pemberitahuan,
    koneksi,
    sambungUlang,
    bicara,
    pilihan,
    gantiPerangkat,
    umumkanUlang,
    palsu,
  };
}
