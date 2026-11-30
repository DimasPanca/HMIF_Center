'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  CalendarClock,
  ExternalLink,
  Lightbulb,
  Newspaper,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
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
import { formatTanggalPendek, formatTanggalWaktu } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';
import {
  FormIde,
  LABEL_FORMAT,
  LABEL_STATUS_KONTEN,
  type AwalIde,
  type IdeTampil,
  type StatusKonten,
} from './FormIde';
import { PanelTren } from './PanelTren';

export interface BeritaTekno {
  judul: string;
  tautan: string;
  sumber: string;
  terbit: string | null;
  cuplikan: string;
}

/** Tema konten teknologi; kata kunci Indonesia dan Inggris karena sebagian sumber berbahasa Inggris. */
const TEMA: { label: string; kata: string[] }[] = [
  {
    label: 'Keamanan & kebocoran data',
    kata: [
      'bocor',
      'kebocoran',
      'breach',
      'leak',
      'hack',
      'peretas',
      'ransomware',
      'malware',
      'phishing',
      'siber',
      'cyber',
      'vulnerab',
      'celah',
      'exploit',
      'data pribadi',
      'scam',
      'penipuan',
    ],
  },
  {
    label: 'AI',
    kata: [
      ' ai ',
      'ai-',
      'kecerdasan buatan',
      'artificial intelligence',
      'chatgpt',
      'openai',
      'gemini',
      'llm',
      'claude',
      'deepfake',
      'machine learning',
    ],
  },
  {
    label: 'Gadget & perangkat',
    kata: [
      'hp ',
      'ponsel',
      'smartphone',
      'iphone',
      'android',
      'samsung',
      'xiaomi',
      'laptop',
      'chip',
      'gadget',
      'wearable',
    ],
  },
  {
    label: 'Startup & bisnis digital',
    kata: [
      'startup',
      'funding',
      'pendanaan',
      'unicorn',
      'e-commerce',
      'fintech',
      'ipo',
      'akuisisi',
      'acquire',
      'raises',
    ],
  },
  {
    label: 'Developer & open source',
    kata: [
      'developer',
      'programmer',
      'open source',
      'github',
      'python',
      'javascript',
      'linux',
      'api',
      'coding',
      'software',
    ],
  },
  {
    label: 'Kebijakan digital',
    kata: [
      'komdigi',
      'regulasi',
      'uu pdp',
      'pdp',
      'pemerintah',
      'pajak digital',
      'blokir',
      'judi online',
      'pse',
      'regulation',
    ],
  },
];

const cocokTema = (b: BeritaTekno, tema: string) => {
  const t = TEMA.find((x) => x.label === tema);
  if (!t) return true;
  const teks = ` ${b.judul} ${b.cuplikan} `.toLowerCase();
  return t.kata.some((k) => teks.includes(k));
};

const KOLOM: { status: StatusKonten; ikon: typeof Lightbulb; kosong: string }[] = [
  {
    status: 'IDE',
    ikon: Lightbulb,
    kosong: 'Simpan berita dari tab Berita teknologi atau tulis ide sendiri.',
  },
  { status: 'DIJADWALKAN', ikon: CalendarClock, kosong: 'Ide yang sudah punya tanggal tayang.' },
  { status: 'TERBIT', ikon: Send, kosong: 'Konten yang sudah diunggah.' },
];

function KartuIde({
  ide,
  bolehTulis,
  onSunting,
  onHapus,
  hapusSibuk,
}: {
  ide: IdeTampil;
  bolehTulis: boolean;
  onSunting: () => void;
  onHapus: () => void;
  hapusSibuk: boolean;
}) {
  return (
    <li className="group flex flex-col gap-2 rounded-lg border border-default bg-panel p-3">
      <p className="text-[14px] leading-5 font-medium text-primary">{ide.judul}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">{LABEL_FORMAT[ide.format]}</Badge>
        {ide.tanggal_rencana ? (
          <span className="inline-flex items-center gap-1 text-[12px] text-secondary">
            <CalendarClock className="size-3.5" aria-hidden="true" />
            {formatTanggalPendek(ide.tanggal_rencana)}
          </span>
        ) : null}
      </div>
      {ide.catatan ? (
        <p className="line-clamp-2 text-[12px] leading-4 text-tertiary">{ide.catatan}</p>
      ) : null}
      <div className="flex items-center gap-1">
        {ide.tautan_terbit ? (
          <a
            href={ide.tautan_terbit}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[12px] font-medium text-link hover:underline"
          >
            Lihat postingan
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        ) : ide.sumber_tautan ? (
          <a
            href={ide.sumber_tautan}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-w-0 items-center gap-1 text-[12px] text-secondary hover:underline"
          >
            <span className="truncate">{ide.sumber || 'Sumber'}</span>
            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
          </a>
        ) : null}
        {bolehTulis ? (
          <span className="ml-auto flex gap-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Sunting ${ide.judul}`}
              onClick={onSunting}
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Hapus ${ide.judul}`}
              loading={hapusSibuk}
              onClick={onHapus}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </span>
        ) : null}
      </div>
    </li>
  );
}

export function PanelKonten({
  berita,
  sumberGagal,
  ide,
  bolehTulis,
}: {
  berita: readonly BeritaTekno[];
  sumberGagal: readonly string[];
  ide: readonly IdeTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'tren' | 'ide' | 'berita'>('tren');
  const [cari, setCari] = useState('');
  const [tema, setTema] = useState('');
  const [sumber, setSumber] = useState('');
  const [form, setForm] = useState<AwalIde>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);

  const tersimpan = useMemo(
    () => new Set(ide.map((i) => i.sumber_tautan).filter(Boolean) as string[]),
    [ide],
  );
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
  const batal = ide.filter((i) => i.status === 'BATAL').length;

  async function simpanCepat(b: BeritaTekno) {
    setSibuk(b.tautan);
    const h = await panggil('/api/departemen/kominfo/konten', 'POST', {
      judul: b.judul.slice(0, 300),
      sumber_tautan: b.tautan,
      sumber: b.sumber,
      catatan: b.cuplikan,
    });
    setSibuk(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  async function hapus(i: IdeTampil) {
    setSibuk(i.id);
    const h = await panggil(`/api/departemen/kominfo/konten/${i.id}`, 'DELETE');
    setSibuk(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          aria-label="Tampilan konten"
          className="inline-flex rounded-lg border border-default bg-subtle p-0.5"
        >
          {(
            [
              ['tren', 'Lagi tren'],
              ['ide', `Ide konten (${ide.length - batal})`],
              ['berita', `Berita teknologi (${berita.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={mode === k}
              onClick={() => setMode(k)}
              data-testid={`konten-mode-${k}`}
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
        {mode === 'tren' ? null : mode === 'ide' ? (
          bolehTulis ? (
            <Button
              size="sm"
              className="ml-auto"
              onClick={() => setForm({})}
              data-testid="ide-tambah"
            >
              <Plus aria-hidden="true" />
              Ide baru
            </Button>
          ) : null
        ) : (
          <div className="grid w-full gap-2 sm:grid-cols-3 lg:ml-auto lg:flex lg:w-auto">
            <div className="relative lg:w-60">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-tertiary"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Cari berita"
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                placeholder="Cari topik…"
                className="h-8 pl-8 text-[13px]"
              />
            </div>
            <Select
              aria-label="Saring tema"
              placeholder={null}
              value={tema}
              onChange={(e) => setTema(e.target.value)}
              className="h-8 w-full text-[13px] lg:w-52"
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
              className="h-8 w-full text-[13px] lg:w-48"
            >
              <option value="">Semua media</option>
              {daftarSumber.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>
      {pesan ? (
        <p role="alert" className="text-[13px] text-danger">
          {pesan}
        </p>
      ) : null}

      {mode === 'tren' ? (
        <PanelTren bolehTulis={bolehTulis} onJadikanIde={(awal) => setForm(awal)} />
      ) : mode === 'ide' ? (
        <div className="grid gap-3 lg:grid-cols-3" data-testid="papan-ide">
          {KOLOM.map(({ status, ikon: Ikon, kosong }) => {
            const isi = ide.filter((i) => i.status === status);
            return (
              <section
                key={status}
                aria-label={LABEL_STATUS_KONTEN[status]}
                className="flex min-w-0 flex-col gap-2 rounded-xl border border-default bg-subtle p-3"
              >
                <h2 className="flex items-center gap-2 px-1 text-[13px] font-semibold text-primary">
                  <Ikon className="size-4 text-secondary" aria-hidden="true" />
                  {LABEL_STATUS_KONTEN[status]}
                  <span className="font-normal text-tertiary tabular-nums">{isi.length}</span>
                </h2>
                {isi.length ? (
                  <ul className="grid gap-2">
                    {isi.map((i) => (
                      <KartuIde
                        key={i.id}
                        ide={i}
                        bolehTulis={bolehTulis}
                        onSunting={() => setForm(i)}
                        onHapus={() => void hapus(i)}
                        hapusSibuk={sibuk === i.id}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="px-1 pb-1 text-[12px] leading-4 text-tertiary">{kosong}</p>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <>
          {sumberGagal.length ? (
            <p className="flex items-center gap-2 text-[12px] text-tertiary">
              <TriangleAlert className="size-3.5 text-warning" aria-hidden="true" />
              Belum dapat memuat: {sumberGagal.join(', ')}. Dicoba lagi otomatis.
            </p>
          ) : null}
          {tampil.length === 0 ? (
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
                    : 'Media teknologi sedang tidak terjangkau. Muat ulang beberapa saat lagi.'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul
              className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-default bg-panel"
              data-testid="konten-umpan"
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
                        size="sm"
                        disabled={sudah}
                        aria-label={sudah ? `${b.judul} sudah jadi ide` : `Jadikan ide: ${b.judul}`}
                        loading={sibuk === b.tautan}
                        onClick={() => void simpanCepat(b)}
                        className="shrink-0"
                      >
                        <Sparkles aria-hidden="true" />
                        <span className="hidden sm:inline">
                          {sudah ? 'Sudah jadi ide' : 'Jadikan ide'}
                        </span>
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <FormIde
        key={form && 'id' in form ? form.id : form ? 'baru' : 'tutup'}
        awal={form}
        onTutup={(ok) => {
          setForm(null);
          if (ok) router.refresh();
        }}
      />
    </div>
  );
}
