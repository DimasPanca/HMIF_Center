'use client';

/**
 * Ruang Rapat Daring (ADR-084). Alur: lobi pra-gabung (cek mic, kamera, speaker) → masuk (pengurus) atau isi nama
 * (tamu) → ruang tunggu bila perlu → ruang rapat → keluar / rapat berakhir. Sinyal lewat `useSaluranRapat`; media lewat
 * `useMediaRapat`.
 *
 * Kestabilan alur (rombak 2026-12-11):
 * - Peserta yang tertandai KELUAR karena lama tidak cek (HP terkunci, tab dibekukan, jaringan putus > 25 detik) — bukan
 *   karena menekan Keluar — dimasukkan lagi otomatis tanpa membongkar media; ruang tetap tampil dengan status
 *   "Menyambungkan ulang ke rapat…". Dikeluarkan host (DITOLAK) tidak dimasukkan lagi.
 * - Menutup/memuat ulang tab mengirim `keluar` (fetch keepalive) supaya peserta lain langsung melihatnya pergi.
 * - Suara yang ditahan kebijakan autoplay peramban memunculkan tombol "Aktifkan suara".
 * - Semua status (menghubungkan, tersambung ulang, mic tidak bersuara, dsb.) tampil di satu daftar status di atas grid.
 *
 * Test id: rapat-pratinjau, rapat-masuk, rapat-lobi, rapat-ruang, rapat-selesai, rapat-ditolak, rapat-keluar,
 * rapat-status, rapat-catat-aktif.
 */
import { AlertTriangle, Check, Copy, Info, Loader2, Video, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { PesertaRapat, StatusPeserta } from '@/lib/rapat/skema';

import { BannerCatat } from './BannerCatat';
import { BilahKontrol } from './BilahKontrol';
import { DialogVoting } from './DialogVoting';
import { FormGabungTamu } from './FormGabungTamu';
import { GridPeserta } from './GridPeserta';
import { IndikatorKoneksi } from './IndikatorKoneksi';
import { LobiRapat } from './LobiRapat';
import { PanelSamping, type TabPanel } from './PanelSamping';
import { useLevelSuara } from './perangkat';
import { PilihPerangkat } from './PilihPerangkat';
import { aktifkanSemuaSuara, PemutarAudio, UbinVideo } from './UbinVideo';
import { type PilihanPerangkat, useMediaRapat } from './useMediaRapat';
import { usePencatat } from './usePencatat';
import { useSaluranRapat } from './useSaluranRapat';

const REAKSI_TAMPIL_MS = 6000;
const MAKS_MASUK_LAGI = 5;
const KUNCI_PERANGKAT = 'hmif-rapat-perangkat';

function useLayarLebar(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia('(min-width: 1280px)');
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia('(min-width: 1280px)').matches,
    () => false,
  );
}

function Durasi({ mulai }: { mulai: string }) {
  const [kini, setKini] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setKini(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const detik = Math.max(0, Math.floor((kini - Date.parse(mulai)) / 1000));
  const j = Math.floor(detik / 3600);
  const m = Math.floor((detik % 3600) / 60);
  const d = detik % 60;
  const dua = (n: number) => String(n).padStart(2, '0');
  return (
    <span className="tabular-nums" aria-label="Lama rapat">
      {j > 0 ? `${j}:${dua(m)}:${dua(d)}` : `${dua(m)}:${dua(d)}`}
    </span>
  );
}

type ItemStatus = { id: string; nada: 'info' | 'peringatan' | 'bahaya'; teks: string; putar?: boolean; aksi?: { label: string; onClick: () => void } };

function DaftarStatus({ item }: { item: ItemStatus[] }) {
  if (!item.length) return null;
  return (
    <ul data-testid="rapat-status" aria-live="polite" className="space-y-1.5">
      {item.map((s) => {
        const Ikon = s.putar ? Loader2 : s.nada === 'bahaya' ? WifiOff : s.nada === 'peringatan' ? AlertTriangle : Info;
        const warna = s.nada === 'bahaya' ? 'text-[var(--danger)]' : s.nada === 'peringatan' ? 'text-[var(--warning)]' : 'text-secondary';
        const latar = s.nada === 'bahaya' ? 'bg-[var(--danger-subtle)]' : s.nada === 'peringatan' ? 'bg-[var(--warning-subtle)]' : 'bg-panel';
        return (
          <li key={s.id} data-status-id={s.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[8px] border border-default px-3 py-2 text-[13px] ${latar}`}>
            <Ikon className={`size-4 shrink-0 ${warna} ${s.putar ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
            <span className="min-w-0 flex-1">{s.teks}</span>
            {s.aksi && (
              <Button size="sm" variant="secondary" onClick={s.aksi.onClick}>
                {s.aksi.label}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Kartu({ kode, judul, testid, children }: { kode: string; judul: string; testid: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-md items-center p-4">
      <section data-testid={testid} className="w-full space-y-4 rounded-[12px] border border-default bg-panel p-6">
        <div className="flex items-center gap-2 text-secondary">
          <Video className="size-4" aria-hidden="true" />
          <span className="font-mono text-[12px]">{kode}</span>
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.01em] text-balance">{judul}</h1>
        {children}
      </section>
    </div>
  );
}

export function RuangRapat({
  kode,
  mode,
  siap,
  palsu,
  judul,
  selesai,
}: {
  kode: string;
  mode: 'pengurus' | 'tamu';
  siap: boolean;
  palsu: boolean;
  namaSaya: string | null;
  judul: string;
  selesai: boolean;
}) {
  const [putaran, setPutaran] = useState(0);
  const [proses, setProses] = useState(false);
  const [galatMasuk, setGalatMasuk] = useState<string | null>(null);
  const [voting, setVoting] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [aturPerangkat, setAturPerangkat] = useState(false);
  /** Percobaan masuk lagi otomatis yang sedang berjalan (null = tidak sedang memulihkan). */
  const [pulih, setPulih] = useState<number | null>(null);
  const pulihRef = useRef<number | null>(null);
  pulihRef.current = pulih;
  const [suaraDiblokir, setSuaraDiblokir] = useState(false);
  const [bisaLayar, setBisaLayar] = useState(false);
  const keluarSendiri = useRef(false);
  const pernahMasuk = useRef(false);
  const s = useSaluranRapat(kode, putaran);
  const k = s.keadaan;

  const saya: PesertaRapat | undefined = useMemo(() => s.peserta.find((p) => p.id === k?.saya.id), [s.peserta, k?.saya.id]);
  const [halaman, setHalaman] = useState(1);
  const [awal, setAwal] = useState({ mic: false, kamera: false });
  const [pilihanLobi, setPilihanLobi] = useState<PilihanPerangkat>({});
  useEffect(() => {
    try {
      const simpan = JSON.parse(localStorage.getItem(KUNCI_PERANGKAT) ?? '{}') as PilihanPerangkat;
      if (simpan && typeof simpan === 'object') setPilihanLobi(simpan);
    } catch {
      // Pilihan tersimpan rusak: pakai perangkat bawaan.
    }
    setBisaLayar(palsu || typeof navigator.mediaDevices?.getDisplayMedia === 'function');
  }, [palsu]);
  const simpanPilihan = useCallback((p: PilihanPerangkat) => {
    try {
      localStorage.setItem(KUNCI_PERANGKAT, JSON.stringify(p));
    } catch {
      // Penyimpanan diblokir (mode privat): pilihan berlaku untuk sesi ini saja.
    }
  }, []);

  const rapatAktif = k?.rapat.status === 'AKTIF';
  const media = useMediaRapat(kode, {
    aktif: rapatAktif && (k?.saya.status === 'MASUK' || pulih !== null),
    palsu,
    saya,
    peserta: s.peserta,
    halaman,
    kirim: s.kirim,
    awal,
    perangkatAwal: pilihanLobi,
  });
  // Persetujuan pencatatan berlaku per siklus: dimatikan lalu dinyalakan lagi → ditanya lagi.
  const catat = k?.rapat.catat === true;
  const [setujuCatat, setSetujuCatat] = useState(false);
  useEffect(() => {
    if (!catat) setSetujuCatat(false);
  }, [catat]);
  usePencatat({ kode, aktif: catat && setujuCatat && k?.saya.status === 'MASUK', micNyala: media.mic, kirim: s.kirim });
  const [sekarang, setSekarang] = useState(() => Date.now());
  const reaksi = s.pesan.filter((m) => m.jenis === 'REAKSI' && sekarang - Date.parse(m.dibuat_pada) < REAKSI_TAMPIL_MS);
  const adaReaksi = reaksi.length > 0;
  useEffect(() => {
    if (!adaReaksi) return;
    const t = setInterval(() => setSekarang(Date.now()), 1000);
    return () => clearInterval(t);
  }, [adaReaksi]);
  useEffect(() => {
    setSekarang(Date.now());
  }, [s.pesan.length]);
  useEffect(() => {
    if (!info) return;
    const t = setTimeout(() => setInfo(null), 4000);
    return () => clearTimeout(t);
  }, [info]);

  const urlMasuk = mode === 'tamu' ? `/api/rapat/tamu/${kode}` : `/api/rapat/${kode}/masuk`;

  async function masuk() {
    setGalatMasuk(null);
    setProses(true);
    try {
      // Tamu yang keluar kembali lewat cookie-nya (route tamu); pengurus lewat route masuk.
      const r = await fetch(urlMasuk, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok) return setGalatMasuk(j?.error?.message ?? 'Belum berhasil masuk rapat.');
      keluarSendiri.current = false;
      setPutaran((n) => n + 1);
    } catch {
      setGalatMasuk('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
    } finally {
      setProses(false);
    }
  }

  // ---- Masuk lagi otomatis setelah tertandai KELUAR karena lama tidak cek ----------------------------------------
  const pewaktuPulih = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const masukLagiOtomatis = useCallback(
    async (percobaan: number) => {
      setPulih(percobaan);
      try {
        const r = await fetch(urlMasuk, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
        if (r.ok && j?.ok) {
          setPutaran((n) => n + 1);
          return;
        }
        if (r.status >= 400 && r.status < 500 && r.status !== 429) {
          // Ditolak (rapat penuh/berakhir/dikeluarkan): berhenti, segarkan keadaan (mungkin rapat baru saja diakhiri),
          // dan tunjukkan alasannya.
          setPulih(null);
          setGalatMasuk(r.status === 422 ? 'Rapat sudah tidak bisa dimasuki lagi.' : (j?.error?.message ?? 'Belum berhasil masuk lagi ke rapat.'));
          setPutaran((n) => n + 1);
          return;
        }
      } catch {
        // Jaringan masih putus: coba lagi di bawah.
      }
      if (percobaan >= MAKS_MASUK_LAGI) {
        setPulih(null);
        setGalatMasuk('Koneksi ke rapat terputus. Periksa internet Anda, lalu tekan Masuk lagi.');
        return;
      }
      pewaktuPulih.current = setTimeout(() => void masukLagiOtomatis(percobaan + 1), 3000);
    },
    [urlMasuk],
  );
  useEffect(() => () => clearTimeout(pewaktuPulih.current), []);

  const statusSaya: StatusPeserta | undefined = k?.saya.status;
  const statusLama = useRef<StatusPeserta | undefined>(undefined);
  const { umumkanUlang } = media;
  useEffect(() => {
    const lama = statusLama.current;
    statusLama.current = statusSaya;
    if (statusSaya === 'MASUK') {
      pernahMasuk.current = true;
      if (pulihRef.current !== null) {
        // Kembali masuk setelah sempat tertandai keluar: server sudah mematikan status layar & melepas trek kita.
        setPulih(null);
        umumkanUlang();
      }
      return;
    }
    if (lama === 'MASUK' && statusSaya === 'KELUAR' && rapatAktif && !keluarSendiri.current) void masukLagiOtomatis(1);
  }, [statusSaya, rapatAktif, masukLagiOtomatis, umumkanUlang]);

  // Menutup/memuat ulang tab = keluar, supaya peserta lain tidak melihat "hantu" selama 25 detik.
  const diRuang = statusSaya === 'MASUK';
  useEffect(() => {
    if (!diRuang) return;
    const pergi = () => {
      void fetch(`/api/rapat/${kode}/aksi`, {
        method: 'POST',
        keepalive: true,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ aksi: { jenis: 'keluar' }, kursor: null }),
      }).catch(() => undefined);
    };
    window.addEventListener('pagehide', pergi);
    return () => window.removeEventListener('pagehide', pergi);
  }, [diRuang, kode]);

  // Autoplay ditahan: klik/tekan apa pun di halaman juga membuka suara.
  useEffect(() => {
    if (!suaraDiblokir) return;
    const coba = () => void aktifkanSemuaSuara().then((ok) => ok && setSuaraDiblokir(false));
    window.addEventListener('pointerdown', coba);
    window.addEventListener('keydown', coba);
    return () => {
      window.removeEventListener('pointerdown', coba);
      window.removeEventListener('keydown', coba);
    };
  }, [suaraDiblokir]);

  function keluar() {
    keluarSendiri.current = true;
    clearTimeout(pewaktuPulih.current);
    setPulih(null);
    void s.kirim({ jenis: 'keluar' });
  }

  async function salin() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/gabung/${kode}`);
      setInfo('Tautan undangan disalin. Bagikan ke peserta yang belum punya akun.');
    } catch {
      setInfo(`Tautan undangan: ${location.origin}/gabung/${kode}`);
    }
  }

  // ---- Panel samping --------------------------------------------------------------------------------------------
  const lebar = useLayarLebar();
  const [panel, setPanel] = useState<'auto' | 'buka' | 'tutup'>('auto');
  const [tab, setTab] = useState<TabPanel>('peserta');
  const panelTerlihat = panel === 'buka' || (panel === 'auto' && lebar);
  const lobi = s.peserta.filter((p) => p.status === 'LOBI');
  const masukSemua = s.peserta.filter((p) => p.status === 'MASUK');
  const host = k ? k.saya.peran !== 'PESERTA' : false;
  function bukaPanel(t: 'peserta' | 'chat') {
    const aktifTab = tab === 'lobi' ? 'peserta' : tab;
    if (panelTerlihat && aktifTab === t) return setPanel('tutup');
    setTab(t === 'peserta' && host && lobi.length > 0 ? 'lobi' : t);
    setPanel('buka');
  }

  // Chat belum dibaca: pesan orang lain yang datang saat tab Chat tidak terlihat.
  const chatOrang = s.pesan.filter((m) => m.jenis === 'CHAT' && m.peserta_id !== saya?.id);
  const idChatTerakhir = chatOrang.at(-1)?.id ?? 0;
  const [dibaca, setDibaca] = useState(0);
  const lihatChat = panelTerlihat && tab === 'chat';
  useEffect(() => {
    if (lihatChat) setDibaca(idChatTerakhir);
  }, [lihatChat, idChatTerakhir]);
  const chatBaru = chatOrang.filter((m) => m.id > dibaca).length;

  // ---- Siapa yang berbicara -------------------------------------------------------------------------------------
  const levelSaya = useLevelSuara(media.mic ? media.trekMic : null);
  const idBicara = useMemo(() => {
    const ids = new Set(s.peserta.filter((p) => p.sesi_sfu && media.bicara.has(p.sesi_sfu)).map((p) => p.id));
    if (saya && levelSaya > 0.35) ids.add(saya.id);
    return ids;
  }, [s.peserta, media.bicara, saya, levelSaya]);

  // ---- Tampilan per tahap ---------------------------------------------------------------------------------------
  const judulRapat = k?.rapat.judul ?? judul;
  const berakhir = selesai || k?.rapat.status === 'SELESAI';

  if (berakhir) {
    return (
      <Kartu kode={kode} judul={judulRapat} testid="rapat-selesai">
        <p className="text-[14px] text-secondary">Rapat telah berakhir. Terima kasih sudah hadir.</p>
        {mode === 'pengurus' && (
          <div className="flex flex-wrap gap-2">
            <Link href={`/rapat/${kode}/hasil`} className={buttonVariants({ variant: 'primary' })}>
              Lihat hasil rapat
            </Link>
            <Link href="/rapat" className={buttonVariants({ variant: 'secondary' })}>
              Daftar rapat
            </Link>
          </div>
        )}
      </Kartu>
    );
  }
  if (!siap) {
    return (
      <Kartu kode={kode} judul={judulRapat} testid="rapat-pratinjau">
        <p className="text-[14px] text-secondary">Rapat daring belum disiapkan Admin.</p>
      </Kartu>
    );
  }
  if (statusSaya === 'DITOLAK') {
    return (
      <Kartu kode={kode} judul={judulRapat} testid="rapat-ditolak">
        <p className="text-[14px] text-secondary">
          {pernahMasuk.current ? 'Host mengeluarkan Anda dari rapat ini.' : 'Host tidak mengizinkan Anda masuk ke rapat ini.'}
        </p>
      </Kartu>
    );
  }
  if (statusSaya === 'LOBI') {
    return (
      <Kartu kode={kode} judul={judulRapat} testid="rapat-lobi">
        <p role="status" className="flex items-start gap-2 text-[14px] text-secondary">
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <span>Menunggu diizinkan host… Halaman ini terbuka otomatis begitu Anda diizinkan.</span>
        </p>
        {s.terputus && <p className="text-[13px] text-[var(--warning)]">Koneksi internet terganggu. Mencoba lagi…</p>}
        <Button
          variant="secondary"
          onClick={() => {
            keluarSendiri.current = true;
            void s.kirim({ jenis: 'keluar' });
          }}
        >
          Batal menunggu
        </Button>
      </Kartu>
    );
  }

  const diDalam = k && saya && (statusSaya === 'MASUK' || pulih !== null);
  if (!diDalam) {
    const keluarTadi = statusSaya === 'KELUAR';
    if (putaran > 0 && !keluarTadi && !s.galat) {
      return (
        <Kartu kode={kode} judul={judulRapat} testid="rapat-pratinjau">
          <p role="status" className="flex items-center gap-2 text-[14px] text-secondary">
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            Menghubungkan ke rapat…
          </p>
        </Kartu>
      );
    }
    return (
      <LobiRapat
        kode={kode}
        judul={judulRapat}
        nilai={awal}
        onUbah={setAwal}
        pilihan={pilihanLobi}
        onPilihan={(p) => {
          setPilihanLobi(p);
          simpanPilihan(p);
        }}
        catatan={
          <>
            {keluarTadi && (
              <p data-testid="rapat-keluar" className="rounded-[8px] border border-default bg-subtle px-3 py-2 text-[13px]">
                Anda sudah keluar dari rapat. Rapat masih berlangsung — Anda bisa masuk lagi.
              </p>
            )}
            {s.galat && putaran > 0 && (
              <p role="alert" className="text-[13px] text-[var(--danger)]">
                {s.galat}
              </p>
            )}
          </>
        }
      >
        {mode === 'tamu' && !keluarTadi ? (
          <FormGabungTamu kode={kode} onMasuk={() => setPutaran((n) => n + 1)} />
        ) : (
          <div className="space-y-2">
            {galatMasuk && (
              <p role="alert" className="text-[13px] text-[var(--danger)]">
                {galatMasuk}
              </p>
            )}
            <Button data-testid="rapat-masuk" className="w-full" loading={proses} onClick={() => void masuk()}>
              {keluarTadi ? 'Masuk lagi' : 'Masuk rapat'}
            </Button>
            {mode === 'pengurus' && (
              <Link href="/rapat" className={`${buttonVariants({ variant: 'ghost' })} w-full`}>
                Kembali ke daftar rapat
              </Link>
            )}
          </div>
        )}
      </LobiRapat>
    );
  }

  // ---- Di dalam rapat --------------------------------------------------------------------------------------------
  const isiUbin = (p: PesertaRapat) => {
    if (p.id === saya.id) {
      if (media.layar && media.aliranLayar) return <UbinVideo aliran={media.aliranLayar} label="Layar yang Anda bagikan" />;
      if (media.kamera && media.aliranLokal) return <UbinVideo aliran={media.aliranLokal} cermin isi label="Kamera Anda" />;
      return null;
    }
    const aliran = p.layar
      ? media.aliranRemote.get(`${p.sesi_sfu}/layar`)
      : p.kamera
        ? media.aliranRemote.get(`${p.sesi_sfu}/video`)
        : undefined;
    return aliran ? <UbinVideo aliran={aliran} isi={!p.layar} label={p.layar ? `Layar ${p.nama}` : `Kamera ${p.nama}`} /> : null;
  };
  const audio = [...media.aliranRemote].filter(([kunci]) => kunci.endsWith('/audio'));
  const tabAktif: TabPanel = tab === 'lobi' && !host ? 'peserta' : tab;

  const status: ItemStatus[] = [];
  if (pulih !== null) status.push({ id: 'pulih', nada: 'peringatan', putar: true, teks: `Koneksi ke rapat sempat terputus. Menyambungkan ulang… (percobaan ${pulih})` });
  else if (s.terputus) status.push({ id: 'sinyal', nada: 'peringatan', putar: true, teks: 'Koneksi internet terganggu. Mencoba lagi…' });
  if (media.koneksi.status === 'gagal') {
    status.push({ id: 'media-gagal', nada: 'bahaya', teks: 'Video dan suara terputus dan belum bisa disambungkan.', aksi: { label: 'Sambungkan ulang', onClick: media.sambungUlang } });
  } else if (media.koneksi.status === 'menyambung-ulang') {
    status.push({ id: 'media-ulang', nada: 'peringatan', putar: true, teks: `Video dan suara terputus. Menyambungkan ulang… (percobaan ${media.koneksi.percobaan})` });
  }
  if (suaraDiblokir) {
    status.push({
      id: 'autoplay',
      nada: 'peringatan',
      teks: 'Peramban menahan suara peserta lain.',
      aksi: { label: 'Aktifkan suara', onClick: () => void aktifkanSemuaSuara().then((ok) => ok && setSuaraDiblokir(false)) },
    });
  }
  if (media.mic && media.micTersumbat) {
    status.push({
      id: 'mic-tersumbat',
      nada: 'peringatan',
      teks: 'Mikrofon menyala tetapi perangkat tidak memberi suara. Periksa tombol bisu di headset atau tutup aplikasi lain yang memakai mikrofon.',
      aksi: { label: 'Pengaturan perangkat', onClick: () => setAturPerangkat(true) },
    });
  }
  if (media.galatPerangkat) status.push({ id: 'perangkat', nada: 'peringatan', teks: media.galatPerangkat, aksi: { label: 'Tutup', onClick: media.hapusGalat } });
  if (host && lobi.length > 0 && !(panelTerlihat && tabAktif === 'lobi')) {
    status.push({
      id: 'menunggu',
      nada: 'info',
      teks: `${lobi.length} orang menunggu di ruang tunggu.`,
      aksi: {
        label: 'Lihat',
        onClick: () => {
          setTab('lobi');
          setPanel('buka');
        },
      },
    });
  }
  if (media.pemberitahuan) status.push({ id: 'pemberitahuan', nada: 'info', teks: media.pemberitahuan });
  if (info) status.push({ id: 'info', nada: 'info', teks: info });
  if (!pulih && !s.terputus && s.galat) status.push({ id: 'galat', nada: 'peringatan', teks: s.galat });

  return (
    <div data-testid="rapat-ruang" className="mx-auto flex w-full max-w-[110rem] flex-1 flex-col gap-3 px-3 pt-3 sm:px-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-semibold tracking-[-0.01em]">{k.rapat.judul}</h1>
          <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-secondary">
            <button
              type="button"
              onClick={() => void salin()}
              className="inline-flex items-center gap-1 rounded-[6px] font-mono text-[12px] outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-[var(--border-focus)]"
              aria-label={`Kode rapat ${kode}, salin tautan undangan`}
              title="Salin tautan undangan"
            >
              {kode}
              {info?.startsWith('Tautan undangan disalin') ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
            </button>
            <span aria-hidden="true">·</span>
            <Durasi mulai={k.rapat.mulai_pada} />
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{masukSemua.length} peserta</span>
            {k.rapat.hemat && <span>· mode hemat: pembaruan lebih jarang</span>}
          </p>
        </div>
        <IndikatorKoneksi koneksi={media.koneksi} sinyalPutus={s.terputus || pulih !== null} palsu={palsu} />
      </header>

      <BannerCatat catat={k.rapat.catat} setuju={setujuCatat} onSetuju={() => setSetujuCatat(true)} onKeluar={keluar} />
      <DaftarStatus item={status} />

      <div className={`grid min-h-0 gap-3 ${panelTerlihat ? 'xl:grid-cols-[minmax(0,1fr)_22rem]' : ''}`}>
        <main className="relative min-w-0">
          <GridPeserta peserta={s.peserta} sayaId={saya.id} halaman={halaman} onHalaman={setHalaman} isiUbin={isiUbin} bicara={idBicara} />
          {audio.map(([kunci, aliran]) => (
            <PemutarAudio key={kunci} aliran={aliran} speaker={media.pilihan.speaker} onDiblokir={() => setSuaraDiblokir(true)} />
          ))}
          {reaksi.length > 0 && (
            <ul aria-label="Reaksi terbaru" className="pointer-events-none absolute bottom-3 left-3 flex max-w-[80%] flex-col items-start gap-1.5 text-[13px]">
              {reaksi.slice(-5).map((m) => (
                <li key={m.id} className="rounded-full border border-default bg-[var(--bg-elevated)] px-2.5 py-0.5 shadow-[var(--shadow-md)]">
                  <span aria-hidden="true">{m.isi}</span> {m.nama}
                </li>
              ))}
            </ul>
          )}
        </main>
        {panelTerlihat && !lebar && (
          <button type="button" aria-label="Tutup panel" className="fixed inset-0 z-30 bg-black/30 xl:hidden" onClick={() => setPanel('tutup')} />
        )}
        <PanelSamping
          className={panelTerlihat ? 'flex' : 'hidden'}
          tab={tabAktif}
          onTab={setTab}
          onTutup={() => setPanel('tutup')}
          peserta={s.peserta}
          pesan={s.pesan}
          voting={s.voting}
          sayaId={saya.id}
          peranSaya={k.saya.peran}
          catat={k.rapat.catat}
          kirim={s.kirim}
        />
      </div>

      <div className="sticky bottom-0 z-20 -mx-3 mt-auto border-t border-default bg-[var(--bg-base)]/95 px-3 py-3 backdrop-blur-sm sm:-mx-4 sm:px-4">
        <BilahKontrol
          k={{
            mic: media.mic,
            kamera: media.kamera,
            layar: media.layar,
            tangan: saya.tangan_pada !== null,
            catat: k.rapat.catat,
            host,
            bisaLayar,
            jumlahPeserta: masukSemua.length,
            menunggu: host ? lobi.length : 0,
            chatBaru,
            panel: panelTerlihat ? (tabAktif === 'chat' ? 'chat' : 'peserta') : null,
          }}
          trekMic={media.trekMic}
          onMic={() => media.setMic(!media.mic)}
          onKamera={() => media.setKamera(!media.kamera)}
          onLayar={() => media.bagiLayar(!media.layar)}
          onTangan={() => void s.kirim({ jenis: 'tangan', naik: saya.tangan_pada === null })}
          onReaksi={(emoji) => void s.kirim({ jenis: 'reaksi', emoji })}
          onVoting={() => setVoting(true)}
          onCatat={() => {
            // Host yang menyalakan pencatatan sudah tahu; tidak perlu ditanya lagi.
            if (!k.rapat.catat) setSetujuCatat(true);
            void s.kirim({ jenis: 'catat', nyala: !k.rapat.catat });
          }}
          onSalin={() => void salin()}
          onPerangkat={() => setAturPerangkat(true)}
          onPanel={bukaPanel}
          onKeluar={keluar}
          onAkhiri={() => void s.kirim({ jenis: 'akhiri' })}
        />
      </div>

      <Dialog open={aturPerangkat} onOpenChange={setAturPerangkat}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pengaturan perangkat</DialogTitle>
            <DialogDescription>Perubahan langsung berlaku tanpa keluar dari rapat.</DialogDescription>
          </DialogHeader>
          <PilihPerangkat
            pilihan={media.pilihan}
            onPilih={(jenis, id) => {
              void media.gantiPerangkat(jenis, id);
              simpanPilihan({ ...media.pilihan, [jenis]: id });
            }}
            trekMic={media.mic ? media.trekMic : null}
            muatUlang={media.trekMic ? 1 : 0}
          />
        </DialogContent>
      </Dialog>

      {voting && (
        <DialogVoting onTutup={() => setVoting(false)} onBuat={(pertanyaan, opsi) => s.kirim({ jenis: 'voting_buat', pertanyaan, opsi })} />
      )}
    </div>
  );
}
