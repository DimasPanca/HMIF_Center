'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Award, ExternalLink, FileText, MessageCircle, Trophy } from 'lucide-react';

import { TautanBagikan } from '@/components/shared/TautanBagikan';
import { Badge } from '@/components/ui/badge';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Select } from '@/components/ui/select';
import {
  LABEL_STATUS_DESAIN,
  LABEL_TINGKAT,
  STATUS_DESAIN,
  type StatusDesain,
} from '@/lib/departemen/prestasi/murni';
import { cn } from '@/lib/utils';
import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';
import type { PrestasiTampil } from './tipe';

const NADA: Record<StatusDesain, 'warning' | 'info' | 'success'> = {
  BELUM: 'warning',
  DIKERJAKAN: 'info',
  SELESAI: 'success',
};

/** Nomor WA → tautan wa.me (awalan 0 diganti 62). */
const tautanWa = (kontak: string) => {
  const angka = kontak.replace(/\D/g, '').replace(/^0/, '62');
  return angka.length >= 9 ? `https://wa.me/${angka}` : null;
};

/**
 * Apresiasi prestasi (ADR-077): setiap isian form prestasi menjadi tugas desain Kominfo dengan status
 * Belum dikerjakan → Dikerjakan → Sudah dikerjakan.
 */
export function PanelApresiasi({ data, bolehTulis }: { data: readonly PrestasiTampil[]; bolehTulis: boolean }) {
  const router = useRouter();
  const [saring, setSaring] = useState<StatusDesain | ''>('');
  const [status, setStatus] = useState<Record<string, StatusDesain>>({});
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const st = (p: PrestasiTampil) => status[p.id] ?? p.status_desain;
  const hitung = (s: StatusDesain) => data.filter((p) => st(p) === s).length;
  const tampil = data.filter((p) => !saring || st(p) === saring);

  async function ubah(p: PrestasiTampil, s: StatusDesain) {
    setStatus((x) => ({ ...x, [p.id]: s }));
    setSibuk(p.id);
    setGalat(null);
    const h = await panggil(`/api/departemen/prestasi/${p.id}`, 'PATCH', { status_desain: s });
    setSibuk(null);
    if (!h.ok) {
      setStatus((x) => ({ ...x, [p.id]: p.status_desain }));
      setGalat(h.pesan);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <TautanBagikan
        judul="Form pendataan prestasi"
        jalur="/prestasi"
        keterangan="Bagikan ke mahasiswa yang berprestasi. Setiap isian otomatis masuk sebagai tugas desain apresiasi."
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Saring status desain">
        {([['', 'Semua', data.length], ...STATUS_DESAIN.map((s) => [s, LABEL_STATUS_DESAIN[s], hitung(s)] as const)] as const).map(
          ([k, label, n]) => (
            <button
              key={k || 'semua'}
              type="button"
              aria-pressed={saring === k}
              onClick={() => setSaring(k as StatusDesain | '')}
              className={cn(
                'h-8 rounded-full border px-3 text-[13px] font-medium transition-colors duration-fast motion-reduce:transition-none',
                saring === k ? 'border-[var(--primary)] bg-[var(--primary-subtle)] text-primary' : 'border-default text-secondary hover:bg-subtle',
              )}
            >
              {label} <span className="tabular-nums text-tertiary">{n}</span>
            </button>
          ),
        )}
      </div>
      {galat ? (
        <p role="alert" className="text-[13px] text-danger">
          {galat}
        </p>
      ) : null}
      {tampil.length === 0 ? (
        <Empty className="min-h-[220px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Trophy aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{data.length ? 'Tidak ada yang cocok' : 'Belum ada prestasi yang masuk'}</EmptyTitle>
            <EmptyDescription>
              {data.length ? 'Pilih status lain.' : 'Bagikan tautan form di atas. Isian baru langsung muncul di sini.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="daftar-apresiasi">
          {tampil.map((p) => {
            const wa = tautanWa(p.kontak);
            return (
              <li key={p.id} className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-default bg-panel">
                {p.ada_foto ? (
                  <a href={`/api/departemen/prestasi/${p.id}/berkas?jenis=foto`} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- berkas privat lewat rute berizin, bukan aset statis */}
                    <img
                      src={`/api/departemen/prestasi/${p.id}/berkas?jenis=foto`}
                      alt={`Foto penyerahan penghargaan ${p.nama}`}
                      loading="lazy"
                      className="aspect-[4/3] w-full bg-subtle object-cover"
                    />
                  </a>
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center bg-subtle text-tertiary">
                    <Award className="size-8" aria-hidden="true" />
                  </div>
                )}
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="soft" tone={NADA[st(p)]}>
                      {LABEL_STATUS_DESAIN[st(p)]}
                    </Badge>
                    <Badge variant="outline">{LABEL_TINGKAT[p.tingkat]}</Badge>
                    {p.peringkat ? <Badge variant="outline">{p.peringkat}</Badge> : null}
                  </div>
                  <p className="font-medium text-primary">{p.nama_prestasi}</p>
                  <p className="text-[13px] leading-5 text-secondary">
                    {p.nama_kegiatan}
                    {p.penyelenggara ? ` · ${p.penyelenggara}` : ''}
                  </p>
                  <p className="text-[13px] text-primary">
                    {p.nama} <span className="text-tertiary">· {p.jurusan}</span>
                  </p>
                  {p.tema ? <p className="text-[12px] text-tertiary">Tema: {p.tema}</p> : null}
                  {p.pembimbing ? <p className="text-[12px] text-tertiary">Pembimbing: {p.pembimbing}</p> : null}
                  <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[12px]">
                    {p.url_penyelenggara ? (
                      <a href={p.url_penyelenggara} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-link hover:underline">
                        <ExternalLink className="size-3" aria-hidden="true" />
                        Laman penyelenggara
                      </a>
                    ) : null}
                    {p.ada_sertifikat ? (
                      <a
                        href={`/api/departemen/prestasi/${p.id}/berkas?jenis=sertifikat`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-link hover:underline"
                      >
                        <FileText className="size-3" aria-hidden="true" />
                        Sertifikat
                      </a>
                    ) : null}
                    {wa ? (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-link hover:underline">
                        <MessageCircle className="size-3" aria-hidden="true" />
                        WhatsApp
                      </a>
                    ) : null}
                    <span className="text-tertiary">{formatTanggalPendek(p.created_at)}</span>
                  </div>
                  {bolehTulis ? (
                    <Select
                      aria-label={`Status desain ${p.nama_prestasi}`}
                      placeholder={null}
                      value={st(p)}
                      disabled={sibuk === p.id}
                      onChange={(e) => void ubah(p, e.target.value as StatusDesain)}
                      className="mt-1 h-8 text-[13px]"
                    >
                      {STATUS_DESAIN.map((s) => (
                        <option key={s} value={s}>
                          {LABEL_STATUS_DESAIN[s]}
                        </option>
                      ))}
                    </Select>
                  ) : null}
                  {p.desain_oleh_nama && st(p) !== 'BELUM' ? (
                    <p className="text-[12px] text-tertiary">Dikerjakan {p.desain_oleh_nama}</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
