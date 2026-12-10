'use client';

/**
 * Ruang Rapat Daring (ADR-084). Alur: pratinjau → masuk (pengurus) atau isi nama (tamu) → ruang tunggu bila perlu →
 * ruang rapat → selesai. Sinyal lewat `useSaluranRapat`; media (Task 7) mengisi ubin grid.
 *
 * Test id: rapat-pratinjau, rapat-masuk, rapat-lobi, rapat-ruang, rapat-selesai, rapat-ditolak, rapat-catat-aktif.
 */
import { Video } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { PesertaRapat } from '@/lib/rapat/skema';

import { BannerCatat } from './BannerCatat';
import { BilahKontrol } from './BilahKontrol';
import { DialogVoting } from './DialogVoting';
import { FormGabungTamu } from './FormGabungTamu';
import { GridPeserta } from './GridPeserta';
import { PanelSamping } from './PanelSamping';
import { PratinjauPerangkat } from './PratinjauPerangkat';
import { PemutarAudio, UbinVideo } from './UbinVideo';
import { useMediaRapat } from './useMediaRapat';
import { usePencatat } from './usePencatat';
import { useSaluranRapat } from './useSaluranRapat';

const REAKSI_TAMPIL_MS = 6000;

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
  const s = useSaluranRapat(kode, putaran);
  const k = s.keadaan;

  const saya: PesertaRapat | undefined = useMemo(() => s.peserta.find((p) => p.id === k?.saya.id), [s.peserta, k?.saya.id]);
  const [halaman, setHalaman] = useState(1);
  const [awal, setAwal] = useState({ mic: false, kamera: false });
  const media = useMediaRapat(kode, {
    aktif: k?.saya.status === 'MASUK' && k.rapat.status === 'AKTIF',
    palsu,
    saya,
    peserta: s.peserta,
    halaman,
    kirim: s.kirim,
    awal,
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

  async function masuk() {
    setGalatMasuk(null);
    setProses(true);
    try {
      // Tamu yang keluar kembali lewat cookie-nya (route tamu); pengurus lewat route masuk.
      const url = mode === 'tamu' ? `/api/rapat/tamu/${kode}` : `/api/rapat/${kode}/masuk`;
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok) return setGalatMasuk(j?.error?.message ?? 'Belum berhasil masuk rapat.');
      setPutaran((n) => n + 1);
    } catch {
      setGalatMasuk('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
    } finally {
      setProses(false);
    }
  }

  async function salin() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/gabung/${kode}`);
      setInfo('Tautan undangan disalin.');
    } catch {
      setInfo(`Tautan undangan: ${location.origin}/gabung/${kode}`);
    }
  }

  const berakhir = selesai || k?.rapat.status === 'SELESAI';
  const kartu = (isi: React.ReactNode, testid: string) => (
    <div className="mx-auto flex min-h-[60dvh] max-w-md items-center p-4">
      <Card data-testid={testid} className="w-full space-y-4 p-6">
        <div className="flex items-center gap-2 text-secondary">
          <Video className="size-4" aria-hidden="true" />
          <span className="font-mono text-[13px]">{kode}</span>
        </div>
        <h1 className="text-xl font-semibold tracking-[-0.01em]">{k?.rapat.judul ?? judul}</h1>
        {isi}
      </Card>
    </div>
  );

  if (berakhir) {
    return kartu(
      <>
        <p className="text-[14px] text-secondary">Rapat telah berakhir.</p>
        {mode === 'pengurus' && (
          <Link href={`/rapat/${kode}/hasil`} className={buttonVariants({ variant: 'secondary' })}>
            Lihat hasil rapat
          </Link>
        )}
      </>,
      'rapat-selesai',
    );
  }
  if (!siap) return kartu(<p className="text-[14px] text-secondary">Rapat daring belum disiapkan Admin.</p>, 'rapat-pratinjau');
  if (k?.saya.status === 'DITOLAK') {
    return kartu(<p className="text-[14px] text-secondary">Host tidak mengizinkan Anda masuk ke rapat ini.</p>, 'rapat-ditolak');
  }
  if (k?.saya.status === 'LOBI') {
    return kartu(
      <p role="status" className="text-[14px] text-secondary">
        Menunggu diizinkan host… Halaman ini terbuka otomatis begitu Anda diizinkan.
      </p>,
      'rapat-lobi',
    );
  }

  if (!k || k.saya.status !== 'MASUK' || !saya) {
    const keluar = k?.saya.status === 'KELUAR';
    if (putaran > 0 && !keluar && !s.galat) return kartu(<p className="text-[14px] text-secondary">Menyambungkan…</p>, 'rapat-pratinjau');
    return kartu(
      <>
        {keluar && <p className="text-[14px] text-secondary">Anda sudah keluar dari rapat.</p>}
        {s.galat && putaran > 0 && (
          <p role="alert" className="text-[13px] text-[var(--danger)]">
            {s.galat}
          </p>
        )}
        <PratinjauPerangkat nilai={awal} onUbah={setAwal} />
        {mode === 'tamu' && !keluar ? (
          <FormGabungTamu kode={kode} onMasuk={() => setPutaran((n) => n + 1)} />
        ) : (
          <>
            {galatMasuk && (
              <p role="alert" className="text-[13px] text-[var(--danger)]">
                {galatMasuk}
              </p>
            )}
            <Button
              data-testid="rapat-masuk"
              className="w-full"
              loading={proses}
              onClick={() => void masuk()}
            >
              {keluar ? 'Masuk lagi' : 'Masuk rapat'}
            </Button>
          </>
        )}
      </>,
      'rapat-pratinjau',
    );
  }

  const host = k.saya.peran !== 'PESERTA';
  const isiUbin = (p: PesertaRapat) => {
    if (p.id === saya.id) {
      if (media.layar && media.aliranLayar) return <UbinVideo aliran={media.aliranLayar} label="Layar yang Anda bagikan" />;
      if (media.kamera && media.aliranLokal) return <UbinVideo aliran={media.aliranLokal} cermin label="Kamera Anda" />;
      return null;
    }
    const aliran = p.layar
      ? media.aliranRemote.get(`${p.sesi_sfu}/layar`)
      : p.kamera
        ? media.aliranRemote.get(`${p.sesi_sfu}/video`)
        : undefined;
    return aliran ? <UbinVideo aliran={aliran} label={p.layar ? `Layar ${p.nama}` : `Kamera ${p.nama}`} /> : null;
  };
  const audio = [...media.aliranRemote].filter(([kunci]) => kunci.endsWith('/audio'));

  return (
    <div data-testid="rapat-ruang" className="mx-auto flex max-w-[110rem] flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold tracking-[-0.01em]">{k.rapat.judul}</h1>
          <p className="text-[13px] text-secondary">
            <span className="font-mono">{kode}</span>
            {k.rapat.hemat && ' · mode hemat: pembaruan lebih jarang'}
          </p>
        </div>
        {(info || s.galat || media.galatPerangkat) && (
          <p role="status" className="text-[13px] text-secondary">
            {s.galat ?? media.galatPerangkat ?? info}
          </p>
        )}
      </header>

      <BannerCatat catat={k.rapat.catat} setuju={setujuCatat} onSetuju={() => setSetujuCatat(true)} onKeluar={() => void s.kirim({ jenis: 'keluar' })} />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <main className="flex min-w-0 flex-col gap-3">
          <GridPeserta peserta={s.peserta} sayaId={saya.id} halaman={halaman} onHalaman={setHalaman} isiUbin={isiUbin} />
          {audio.map(([kunci, aliran]) => (
            <PemutarAudio key={kunci} aliran={aliran} />
          ))}
          {reaksi.length > 0 && (
            <ul aria-label="Reaksi terbaru" className="flex flex-wrap justify-center gap-2 text-[13px]">
              {reaksi.slice(-6).map((m) => (
                <li key={m.id} className="rounded-full border border-default bg-panel px-2.5 py-0.5">
                  <span aria-hidden="true">{m.isi}</span> {m.nama}
                </li>
              ))}
            </ul>
          )}
          <BilahKontrol
            k={{ mic: media.mic, kamera: media.kamera, layar: media.layar, tangan: saya.tangan_pada !== null, catat: k.rapat.catat, host }}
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
            onKeluar={() => void s.kirim({ jenis: 'keluar' })}
            onAkhiri={() => void s.kirim({ jenis: 'akhiri' })}
          />
        </main>
        <PanelSamping
          peserta={s.peserta}
          pesan={s.pesan}
          voting={s.voting}
          sayaId={saya.id}
          peranSaya={k.saya.peran}
          catat={k.rapat.catat}
          kirim={s.kirim}
        />
      </div>

      {voting && (
        <DialogVoting onTutup={() => setVoting(false)} onBuat={(pertanyaan, opsi) => s.kirim({ jenis: 'voting_buat', pertanyaan, opsi })} />
      )}
    </div>
  );
}
