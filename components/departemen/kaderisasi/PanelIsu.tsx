'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  FilePlus2,
  Newspaper,
  Search,
  Trash2,
  TriangleAlert,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { formatTanggalWaktu } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';
import { FormKajianBaru } from './PanelKajian';

export interface BeritaTampil {
  judul: string;
  tautan: string;
  sumber: string;
  terbit: string | null;
  cuplikan: string;
}

export interface BahanTampil {
  id: string;
  judul: string;
  tautan: string;
  sumber: string;
  terbit: string | null;
  catatan: string;
  penyimpan: string | null;
  created_at: string;
}

/** Kata kunci isu yang lazim dikaji BEM/HMJ: kebijakan publik, pendidikan, hukum, ekonomi. */
const TEMA: { label: string; kata: string[] }[] = [
  {
    label: 'Pendidikan',
    kata: [
      'pendidikan',
      'kampus',
      'mahasiswa',
      'ukt',
      'kemendikti',
      'sekolah',
      'guru',
      'beasiswa',
      'universitas',
    ],
  },
  {
    label: 'Kebijakan & hukum',
    kata: [
      'ruu',
      'undang-undang',
      'dpr',
      'mk ',
      'mahkamah',
      'perppu',
      'regulasi',
      'kebijakan',
      'peraturan',
      'kpk',
      'korupsi',
    ],
  },
  {
    label: 'Ekonomi',
    kata: ['harga', 'pajak', 'ppn', 'inflasi', 'bbm', 'subsidi', 'apbn', 'ekonomi', 'upah', 'phk'],
  },
  {
    label: 'Teknologi & data',
    kata: [
      'digital',
      'data pribadi',
      'siber',
      'ai ',
      'kecerdasan buatan',
      'internet',
      'komdigi',
      'judi online',
      'pdn',
    ],
  },
  {
    label: 'Lingkungan',
    kata: ['banjir', 'iklim', 'lingkungan', 'tambang', 'deforestasi', 'polusi', 'sampah'],
  },
];

const cocokTema = (b: BeritaTampil, tema: string) => {
  const t = TEMA.find((x) => x.label === tema);
  if (!t) return true;
  const teks = ` ${b.judul} ${b.cuplikan} `.toLowerCase();
  return t.kata.some((k) => teks.includes(k));
};

export function PanelIsu({
  berita,
  sumberGagal,
  bahan,
  bolehTulis,
}: {
  berita: readonly BeritaTampil[];
  sumberGagal: readonly string[];
  bahan: readonly BahanTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'umpan' | 'tersimpan'>('umpan');
  const [cari, setCari] = useState('');
  const [tema, setTema] = useState('');
  const [sumber, setSumber] = useState('');
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);
  const [kajianDari, setKajianDari] = useState<BahanTampil | null>(null);

  const tersimpan = useMemo(() => new Set(bahan.map((b) => b.tautan)), [bahan]);
  const daftarSumber = useMemo(() => [...new Set(berita.map((b) => b.sumber))].sort(), [berita]);
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return berita.filter(
      (b) =>
        (!sumber || b.sumber === sumber) &&
        cocokTema(b, tema) &&
        (!q || b.judul.toLowerCase().includes(q) || b.cuplikan.toLowerCase().includes(q)),
    );
  }, [berita, cari, tema, sumber]);

  async function simpan(b: BeritaTampil) {
    setSibuk(b.tautan);
    const h = await panggil('/api/departemen/kaderisasi/isu', 'POST', {
      judul: b.judul,
      tautan: b.tautan,
      sumber: b.sumber,
      terbit: b.terbit,
    });
    setSibuk(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  async function hapus(id: string) {
    setSibuk(id);
    const h = await panggil(`/api/departemen/kaderisasi/isu/${id}`, 'DELETE');
    setSibuk(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          aria-label="Tampilan isu"
          className="inline-flex rounded-lg border border-default bg-subtle p-0.5"
        >
          {(
            [
              ['umpan', `Berita terbaru (${berita.length})`],
              ['tersimpan', `Bahan tersimpan (${bahan.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={mode === k}
              onClick={() => setMode(k)}
              data-testid={`isu-mode-${k}`}
              className={cn(
                'h-7 rounded-md px-3 text-[13px] font-medium transition-colors duration-fast motion-reduce:transition-none',
                mode === k
                  ? 'bg-panel text-primary shadow-xs'
                  : 'text-secondary hover:text-primary',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 'umpan' ? (
          <>
            <div className="relative w-full sm:ml-auto sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-tertiary"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Cari berita"
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                placeholder="Cari isu…"
                className="h-8 pl-8 text-[13px]"
              />
            </div>
            <Select
              aria-label="Saring tema"
              placeholder={null}
              value={tema}
              onChange={(e) => setTema(e.target.value)}
              className="h-8 w-full text-[13px] sm:w-44"
            >
              <option value="">Semua tema</option>
              {TEMA.map((t) => (
                <option key={t.label} value={t.label}>
                  {t.label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Saring media"
              placeholder={null}
              value={sumber}
              onChange={(e) => setSumber(e.target.value)}
              className="h-8 w-full text-[13px] sm:w-40"
            >
              <option value="">Semua media</option>
              {daftarSumber.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </>
        ) : null}
      </div>

      {sumberGagal.length && mode === 'umpan' ? (
        <p className="flex items-center gap-2 text-[12px] text-tertiary">
          <TriangleAlert className="size-3.5 text-warning" aria-hidden="true" />
          Belum dapat memuat: {sumberGagal.join(', ')}. Dicoba lagi otomatis.
        </p>
      ) : null}
      {pesan ? (
        <p role="alert" className="text-[13px] text-danger">
          {pesan}
        </p>
      ) : null}

      {mode === 'umpan' ? (
        tampil.length === 0 ? (
          <Empty className="min-h-[240px] border border-default">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Newspaper aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>
                {berita.length ? 'Tidak ada berita yang cocok' : 'Umpan berita belum termuat'}
              </EmptyTitle>
              <EmptyDescription>
                {berita.length
                  ? 'Ganti tema, media, atau kata kunci.'
                  : 'Media nasional sedang tidak terjangkau. Muat ulang halaman beberapa saat lagi.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul
            className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-default bg-panel"
            data-testid="isu-umpan"
          >
            {tampil.slice(0, 120).map((b) => {
              const sudah = tersimpan.has(b.tautan);
              return (
                <li key={b.tautan} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <a
                      href={b.tautan}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[14px] leading-5 font-medium text-primary hover:underline"
                    >
                      {b.judul}
                    </a>
                    {b.cuplikan ? (
                      <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-secondary">
                        {b.cuplikan}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[12px] text-tertiary">
                      {b.sumber}
                      {b.terbit ? ` · ${formatTanggalWaktu(b.terbit)}` : ''}
                    </p>
                  </div>
                  {bolehTulis ? (
                    <Button
                      variant={sudah ? 'ghost' : 'outline'}
                      size="icon-sm"
                      disabled={sudah}
                      title={sudah ? 'Sudah disimpan' : 'Simpan sebagai bahan kajian'}
                      aria-label={sudah ? `${b.judul} sudah disimpan` : `Simpan ${b.judul}`}
                      loading={sibuk === b.tautan}
                      onClick={() => void simpan(b)}
                    >
                      {sudah ? (
                        <BookmarkCheck aria-hidden="true" />
                      ) : (
                        <Bookmark aria-hidden="true" />
                      )}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )
      ) : bahan.length === 0 ? (
        <Empty className="min-h-[240px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bookmark aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada bahan isu</EmptyTitle>
            <EmptyDescription>
              Tandai berita di tab Berita terbaru untuk mengumpulkan bahan kajian bersama.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul
          className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-default bg-panel"
          data-testid="isu-tersimpan"
        >
          {bahan.map((b) => (
            <li key={b.id} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <a
                  href={b.tautan}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-start gap-1 text-[14px] leading-5 font-medium text-primary hover:underline"
                >
                  {b.judul}
                  <ExternalLink
                    className="mt-0.5 size-3.5 shrink-0 text-tertiary"
                    aria-hidden="true"
                  />
                </a>
                <p className="mt-1 text-[12px] text-tertiary">
                  {[
                    b.sumber,
                    b.terbit ? formatTanggalWaktu(b.terbit) : null,
                    b.penyimpan ? `disimpan ${b.penyimpan}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">
                {b.sumber || 'Berita'}
              </Badge>
              {bolehTulis ? (
                <div className="flex shrink-0 gap-1">
                  <Button
                    variant="outline"
                    size="icon-sm"
                    title="Jadikan arsip kajian"
                    aria-label={`Jadikan ${b.judul} arsip kajian`}
                    onClick={() => setKajianDari(b)}
                  >
                    <FilePlus2 aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Hapus ${b.judul}`}
                    loading={sibuk === b.id}
                    onClick={() => void hapus(b.id)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <FormKajianBaru
        buka={kajianDari !== null}
        awal={
          kajianDari
            ? { judul: `Kajian: ${kajianDari.judul}`.slice(0, 300), tautan: kajianDari.tautan }
            : null
        }
        onTutup={(ok) => {
          setKajianDari(null);
          if (ok) router.push('/ruang/kaderisasi?tab=kajian');
        }}
      />
    </div>
  );
}
