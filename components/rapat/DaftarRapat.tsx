'use client';

/**
 * Daftar Rapat Daring periode aktif + tombol Buat rapat (ADR-084).
 * Test id: rapat-buat, rapat-belum-siap, rapat-kuota.
 */
import { Plus, Video } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { DialogBuatRapat } from '@/components/rapat/DialogBuatRapat';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { RingkasRapat } from '@/lib/rapat/service';
import { formatTanggalPanjang } from '@/lib/utils/format-tanggal';

const jam = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso));

export function DaftarRapat({
  rapat,
  siap,
  bolehBuat,
  kuota,
  pemakaian,
}: {
  rapat: RingkasRapat[];
  siap: boolean;
  bolehBuat: boolean;
  kuota: 'NORMAL' | 'HEMAT' | 'TOLAK';
  pemakaian: { terpakai: number; batas: number } | null;
}) {
  const [buka, setBuka] = useState(false);
  const aktif = rapat.filter((r) => r.status === 'AKTIF');
  const selesai = rapat.filter((r) => r.status === 'SELESAI');

  return (
    <>
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">Rapat Daring</h1>
          <p className="mt-1 max-w-2xl text-[14px] leading-5 text-secondary">
            Rapat video di HMIF Center. Tamu tanpa akun bisa ikut lewat tautan dan menunggu diizinkan host.
          </p>
        </div>
        {bolehBuat && (
          <Button data-testid="rapat-buat" onClick={() => setBuka(true)} disabled={!siap || kuota === 'TOLAK'}>
            <Plus className="size-4" aria-hidden="true" />
            Buat rapat
          </Button>
        )}
      </header>

      {!siap && (
        <p data-testid="rapat-belum-siap" className="rounded-[12px] border border-default bg-panel p-4 text-[14px] text-secondary">
          Rapat daring belum disiapkan Admin (kunci Cloudflare Realtime belum diisi).
        </p>
      )}
      {kuota !== 'NORMAL' && (
        <p data-testid="rapat-kuota" role="status" className="rounded-[12px] border border-default bg-panel p-4 text-[14px]">
          {kuota === 'TOLAK'
            ? 'Kuota rapat daring bulan ini habis. Rapat baru bisa dibuat lagi bulan depan.'
            : 'Pemakaian rapat daring bulan ini tinggi; rapat baru memperbarui data lebih jarang supaya kuota aman.'}
        </p>
      )}
      {pemakaian && (
        <p className="text-[13px] text-secondary tabular-nums">
          Perkiraan panggilan rapat bulan ini: {pemakaian.terpakai.toLocaleString('id-ID')} dari {pemakaian.batas.toLocaleString('id-ID')}.
        </p>
      )}

      <section aria-labelledby="rapat-aktif" className="space-y-2">
        <h2 id="rapat-aktif" className="text-[15px] font-semibold">Sedang berlangsung</h2>
        {aktif.length === 0 ? (
          <p className="text-[14px] text-secondary">Tidak ada rapat yang sedang berlangsung.</p>
        ) : (
          aktif.map((r) => (
            <Card key={r.kode} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{r.judul}</p>
                <p className="text-[13px] text-secondary">
                  Mulai {jam(r.mulai_pada)} · {r.pembuat} · {r.jumlah_masuk} peserta · <span className="font-mono">{r.kode}</span>
                </p>
              </div>
              <Link href={`/rapat/${r.kode}`} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
                <Video className="size-4" aria-hidden="true" />
                Gabung
              </Link>
            </Card>
          ))
        )}
      </section>

      <section aria-labelledby="rapat-selesai" className="space-y-2">
        <h2 id="rapat-selesai" className="text-[15px] font-semibold">Rapat terakhir</h2>
        {selesai.length === 0 ? (
          <p className="text-[14px] text-secondary">Belum ada rapat yang selesai.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-default)] rounded-[12px] border border-default bg-panel">
            {selesai.map((r) => (
              <li key={r.kode} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium">{r.judul}</p>
                  <p className="text-[13px] text-secondary">
                    {formatTanggalPanjang(r.mulai_pada.slice(0, 10))} · {jam(r.mulai_pada)} · {r.jumlah_hadir} hadir
                  </p>
                </div>
                <Link href={`/rapat/${r.kode}/hasil`} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                  Hasil rapat
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {buka && <DialogBuatRapat onTutup={() => setBuka(false)} />}
    </>
  );
}
