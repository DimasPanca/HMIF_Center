'use client';

/**
 * Hasil Rapat Daring (ADR-084): ringkasan AI, keputusan, tugas, kehadiran, tamu, voting, transkrip, chat.
 * "Jadikan notulensi" membuka form notulensi yang sudah terisi; tidak ada yang tersimpan sebelum notulis menyimpan.
 * Test id: rapat-hasil, rapat-hasil-ringkasan, rapat-jadikan-notulensi.
 */
import { FileText, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { HasilRapatData } from '@/lib/rapat/notulensi';
import { formatTanggalPanjang } from '@/lib/utils/format-tanggal';

const MAKS_MUAT_ULANG = 12;
const JEDA_MUAT_ULANG_MS = 5000;

const jam = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso));
const tanggal = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(iso));

export function HasilRapat({ data, bolehNotulensi }: { data: HasilRapatData; bolehNotulensi: boolean }) {
  const router = useRouter();
  const { rapat, ringkasan } = data;
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const muatUlang = useRef(0);

  // Ringkasan otomatis dibuat di latar setelah rapat diakhiri; muat ulang sebentar sampai tersedia.
  const menunggu = rapat.pernah_catat && !ringkasan && data.transkrip.length > 0;
  useEffect(() => {
    if (!menunggu || muatUlang.current >= MAKS_MUAT_ULANG) return;
    const t = setTimeout(() => {
      muatUlang.current += 1;
      router.refresh();
    }, JEDA_MUAT_ULANG_MS);
    return () => clearTimeout(t);
  }, [menunggu, router, data]);

  async function ringkasUlang() {
    setGalat(null);
    setProses(true);
    try {
      const r = await fetch(`/api/rapat/${rapat.kode}/ringkas`, { method: 'POST' });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok) return setGalat(j?.error?.message ?? 'Ringkasan belum berhasil dibuat.');
      router.refresh();
    } catch {
      setGalat('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
    } finally {
      setProses(false);
    }
  }

  return (
    <div data-testid="rapat-hasil" className="space-y-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{rapat.judul}</h1>
          <p className="mt-1 text-[14px] text-secondary">
            {formatTanggalPanjang(tanggal(rapat.mulai_pada))} · {jam(rapat.mulai_pada)}
            {rapat.selesai_pada ? `–${jam(rapat.selesai_pada)}` : ''} · <span className="font-mono">{rapat.kode}</span>
          </p>
        </div>
        {bolehNotulensi && (
          <Link
            data-testid="rapat-jadikan-notulensi"
            href={`/sekretariat/notulensi/baru?rapat=${rapat.kode}`}
            className={buttonVariants({ variant: 'primary' })}
          >
            <FileText className="size-4" aria-hidden="true" />
            Jadikan notulensi
          </Link>
        )}
      </header>

      <Card data-testid="rapat-hasil-ringkasan" className="space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Ringkasan AI</h2>
          {rapat.pernah_catat && data.transkrip.length > 0 && (
            <Button variant="ghost" size="sm" loading={proses} onClick={() => void ringkasUlang()}>
              <RefreshCw className="size-4" aria-hidden="true" />
              {ringkasan ? 'Buat ulang' : 'Buat ringkasan'}
            </Button>
          )}
        </div>
        {ringkasan ? (
          <>
            <p className="whitespace-pre-wrap text-[14px] leading-6">{ringkasan.ringkasan}</p>
            {ringkasan.keputusan.length > 0 && (
              <div>
                <h3 className="text-[13px] font-medium text-secondary">Keputusan</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[14px]">
                  {ringkasan.keputusan.map((k, i) => (
                    <li key={i}>{k}</li>
                  ))}
                </ul>
              </div>
            )}
            {ringkasan.action_items.length > 0 && (
              <div>
                <h3 className="text-[13px] font-medium text-secondary">Tugas</h3>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[14px]">
                  {ringkasan.action_items.map((a, i) => (
                    <li key={i}>
                      {a.tugas}
                      {a.pic_nama && <span className="text-secondary"> · {a.pic_nama}</span>}
                      {a.deadline && <span className="text-secondary"> · {formatTanggalPanjang(a.deadline)}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-[12px] text-secondary">Dibuat AI dari transkrip; periksa sebelum dijadikan notulensi.</p>
          </>
        ) : (
          <p className="text-[14px] text-secondary">
            {!rapat.pernah_catat
              ? 'Pencatatan tidak dinyalakan di rapat ini, jadi tidak ada ringkasan otomatis.'
              : data.transkrip.length === 0
                ? 'Pencatatan sempat dinyalakan, tetapi tidak ada ucapan yang tercatat.'
                : 'Ringkasan sedang dibuat… Halaman ini memuat ulang sendiri.'}
          </p>
        )}
        {data.tak_tercatat.length > 0 && (
          <p className="text-[13px] text-secondary">
            Ucapan {data.tak_tercatat.join(', ')} tidak tercatat (peramban tidak mendukung pengenalan suara).
          </p>
        )}
        {galat && (
          <p role="alert" className="text-[13px] text-[var(--danger)]">
            {galat}
          </p>
        )}
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="space-y-2 p-5">
          <h2 className="text-[15px] font-semibold">Kehadiran pengurus ({data.kehadiran.length})</h2>
          <ul className="space-y-1 text-[14px]">
            {data.kehadiran.map((k) => (
              <li key={k.user_id} className="flex justify-between gap-2">
                <span className="truncate">{k.nama}</span>
                <span className="shrink-0 text-secondary tabular-nums">{Math.max(1, Math.round(k.detik_hadir / 60))} menit</span>
              </li>
            ))}
          </ul>
          {data.tamu.length > 0 && (
            <>
              <h3 className="pt-2 text-[13px] font-medium text-secondary">Tamu ({data.tamu.length})</h3>
              <p className="text-[14px]">{data.tamu.join(', ')}</p>
            </>
          )}
        </Card>
        <Card className="space-y-2 p-5">
          <h2 className="text-[15px] font-semibold">Voting</h2>
          {data.voting.length === 0 ? (
            <p className="text-[14px] text-secondary">Tidak ada voting.</p>
          ) : (
            <ul className="space-y-2 text-[14px]">
              {data.voting.map((v, i) => (
                <li key={i}>
                  <p className="font-medium">{v.pertanyaan}</p>
                  <p className="text-secondary tabular-nums">{v.opsi.map((o, j) => `${o}: ${v.jumlah[j] ?? 0}`).join(' · ')}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {data.transkrip.length > 0 && (
        <details className="rounded-[12px] border border-default bg-panel p-5">
          <summary className="cursor-pointer text-[15px] font-semibold">Transkrip ({data.transkrip.length} ucapan)</summary>
          <ol className="mt-3 space-y-1.5 text-[14px]">
            {data.transkrip.map((t, i) => (
              <li key={i}>
                <span className="text-secondary tabular-nums">{jam(t.waktu)}</span> <span className="font-medium">{t.nama}:</span> {t.teks}
              </li>
            ))}
          </ol>
        </details>
      )}
      {data.chat.length > 0 && (
        <details className="rounded-[12px] border border-default bg-panel p-5">
          <summary className="cursor-pointer text-[15px] font-semibold">Chat ({data.chat.length} pesan)</summary>
          <ol className="mt-3 space-y-1.5 text-[14px]">
            {data.chat.map((m, i) => (
              <li key={i} className="break-words">
                <span className="text-secondary tabular-nums">{jam(m.dibuat_pada)}</span> <span className="font-medium">{m.nama}:</span> {m.isi}
              </li>
            ))}
          </ol>
        </details>
      )}
      <p className="text-[12px] text-secondary">Transkrip dan chat dihapus otomatis 30 hari setelah rapat selesai.</p>
    </div>
  );
}
