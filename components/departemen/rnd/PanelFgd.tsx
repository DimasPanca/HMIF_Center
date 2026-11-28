'use client';

import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  MessagesSquare,
  Newspaper,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { formatTanggalPendek, formatTanggalWaktu } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';

type Status = 'USULAN' | 'DIPILIH' | 'TERLAKSANA' | 'BATAL';

export interface TopikTampil {
  id: string;
  judul: string;
  latar: string;
  sumber_tautan: string | null;
  sumber: string;
  status: Status;
  tanggal_fgd: string | null;
  narasumber: string;
  hasil: string;
  pengusul: string | null;
}

export interface BeritaFgd {
  judul: string;
  tautan: string;
  sumber: string;
  terbit: string | null;
  cuplikan: string;
}

const LABEL: Record<Status, string> = {
  USULAN: 'Usulan',
  DIPILIH: 'Dipilih',
  TERLAKSANA: 'Terlaksana',
  BATAL: 'Batal',
};

/** Isu yang biasanya enak didiskusikan: dampak sosial, etika, kebijakan, karier. */
const TEMA: { label: string; kata: string[] }[] = [
  {
    label: 'AI & etika',
    kata: [
      ' ai ',
      'ai-',
      'kecerdasan buatan',
      'artificial intelligence',
      'chatgpt',
      'openai',
      'gemini',
      'llm',
      'deepfake',
      'ethic',
    ],
  },
  {
    label: 'Keamanan & privasi',
    kata: [
      'bocor',
      'breach',
      'leak',
      'hack',
      'ransomware',
      'malware',
      'phishing',
      'siber',
      'cyber',
      'privasi',
      'privacy',
      'data pribadi',
    ],
  },
  {
    label: 'Kebijakan digital',
    kata: [
      'komdigi',
      'regulasi',
      'regulation',
      'pemerintah',
      'blokir',
      'uu ',
      'pajak digital',
      'judi online',
    ],
  },
  {
    label: 'Industri & karier',
    kata: [
      'phk',
      'layoff',
      'startup',
      'funding',
      'pendanaan',
      'karier',
      'career',
      'hiring',
      'talenta',
    ],
  },
  {
    label: 'Developer & open source',
    kata: [
      'open source',
      'github',
      'developer',
      'programmer',
      'linux',
      'python',
      'javascript',
      'software',
    ],
  },
];

const cocokTema = (b: BeritaFgd, tema: string) => {
  const t = TEMA.find((x) => x.label === tema);
  if (!t) return true;
  const teks = ` ${b.judul} ${b.cuplikan} `.toLowerCase();
  return t.kata.some((k) => teks.includes(k));
};

const KOLOM: { status: Status; ikon: typeof Lightbulb; kosong: string }[] = [
  {
    status: 'USULAN',
    ikon: Lightbulb,
    kosong: 'Ambil dari tab Berita teknologi atau tulis usulan sendiri.',
  },
  { status: 'DIPILIH', ikon: CalendarCheck, kosong: 'Topik yang akan dibawa ke forum.' },
  { status: 'TERLAKSANA', ikon: CheckCircle2, kosong: 'FGD yang sudah digelar beserta hasilnya.' },
];

type AwalTopik = TopikTampil | Partial<Omit<TopikTampil, 'id'>> | null;

function FormTopik({ awal, onTutup }: { awal: AwalTopik; onTutup: (ok: boolean) => void }) {
  const id = useId();
  const sunting = awal && 'id' in awal ? awal : null;
  const [n, setN] = useState(() => ({
    judul: awal?.judul ?? '',
    latar: awal?.latar ?? '',
    sumber_tautan: awal?.sumber_tautan ?? '',
    sumber: awal?.sumber ?? '',
    status: (awal?.status ?? 'USULAN') as Status,
    tanggal_fgd: awal?.tanggal_fgd ?? '',
    narasumber: awal?.narasumber ?? '',
    hasil: awal?.hasil ?? '',
  }));
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const ubah = <K extends keyof typeof n>(k: K, v: (typeof n)[K]) =>
    setN((x) => ({ ...x, [k]: v }));

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    const h = sunting
      ? await panggil(`/api/departemen/rnd/fgd/${sunting.id}`, 'PUT', n)
      : await panggil('/api/departemen/rnd/fgd', 'POST', n);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  return (
    <Dialog open={awal !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-topik">
          <DialogHeader>
            <DialogTitle>{sunting ? 'Sunting topik FGD' : 'Usulan topik FGD'}</DialogTitle>
            <DialogDescription>
              Rumuskan sebagai pertanyaan yang bisa diperdebatkan supaya diskusinya hidup.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-judul`}>Topik</Label>
              <Input
                id={`${id}-judul`}
                value={n.judul}
                maxLength={300}
                onChange={(e) => ubah('judul', e.target.value)}
                placeholder="Mis. Perlukah kampus melarang AI generatif untuk tugas?"
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-latar`}>Latar belakang</Label>
              <Textarea
                id={`${id}-latar`}
                rows={3}
                value={n.latar}
                maxLength={3000}
                onChange={(e) => ubah('latar', e.target.value)}
                placeholder="Kenapa isu ini penting untuk mahasiswa Informatika…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-status`}>Status</Label>
              <Select
                id={`${id}-status`}
                placeholder={null}
                value={n.status}
                onChange={(e) => ubah('status', e.target.value as Status)}
              >
                {(Object.keys(LABEL) as Status[]).map((s) => (
                  <option key={s} value={s}>
                    {LABEL[s]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tanggal`}>
                Tanggal FGD{' '}
                {n.status === 'TERLAKSANA' ? null : (
                  <span className="font-normal text-tertiary">(opsional)</span>
                )}
              </Label>
              <Input
                id={`${id}-tanggal`}
                type="date"
                value={n.tanggal_fgd}
                onChange={(e) => ubah('tanggal_fgd', e.target.value)}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-narasumber`}>Pemantik / narasumber</Label>
              <Input
                id={`${id}-narasumber`}
                value={n.narasumber}
                maxLength={300}
                onChange={(e) => ubah('narasumber', e.target.value)}
              />
            </div>
            {n.status === 'TERLAKSANA' ? (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor={`${id}-hasil`}>Hasil diskusi</Label>
                <Textarea
                  id={`${id}-hasil`}
                  rows={3}
                  value={n.hasil}
                  maxLength={3000}
                  onChange={(e) => ubah('hasil', e.target.value)}
                  placeholder="Kesimpulan, rekomendasi, tindak lanjut…"
                />
              </div>
            ) : null}
            {n.sumber_tautan ? (
              <p className="truncate text-[12px] text-tertiary sm:col-span-2">
                Sumber: {n.sumber ? `${n.sumber} · ` : ''}
                {n.sumber_tautan}
              </p>
            ) : null}
          </div>
          {galat ? (
            <p role="alert" className="text-[13px] text-danger">
              {galat}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={proses} onClick={() => onTutup(false)}>
              Batal
            </Button>
            <Button type="submit" loading={proses}>
              Simpan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PanelFgd({
  berita,
  sumberGagal,
  topik,
  bolehTulis,
}: {
  berita: readonly BeritaFgd[];
  sumberGagal: readonly string[];
  topik: readonly TopikTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'topik' | 'berita'>('topik');
  const [cari, setCari] = useState('');
  const [tema, setTema] = useState('');
  const [form, setForm] = useState<AwalTopik>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);
  const tersimpan = useMemo(
    () => new Set(topik.map((t) => t.sumber_tautan).filter(Boolean) as string[]),
    [topik],
  );
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return berita.filter(
      (b) => cocokTema(b, tema) && (!q || `${b.judul} ${b.cuplikan}`.toLowerCase().includes(q)),
    );
  }, [berita, cari, tema]);

  async function hapus(t: TopikTampil) {
    setSibuk(t.id);
    const h = await panggil(`/api/departemen/rnd/fgd/${t.id}`, 'DELETE');
    setSibuk(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="tablist"
          aria-label="Tampilan FGD"
          className="inline-flex rounded-lg border border-default bg-subtle p-0.5"
        >
          {(
            [
              ['topik', `Topik FGD (${topik.filter((t) => t.status !== 'BATAL').length})`],
              ['berita', `Berita teknologi (${berita.length})`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={mode === k}
              onClick={() => setMode(k)}
              data-testid={`fgd-mode-${k}`}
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
        {mode === 'topik' ? (
          bolehTulis ? (
            <Button
              size="sm"
              className="ml-auto"
              onClick={() => setForm({})}
              data-testid="topik-tambah"
            >
              <Plus aria-hidden="true" />
              Usulan topik
            </Button>
          ) : null
        ) : (
          <div className="grid w-full gap-2 sm:grid-cols-2 lg:ml-auto lg:flex lg:w-auto">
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
                placeholder="Cari isu…"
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
          </div>
        )}
      </div>
      {pesan ? (
        <p role="alert" className="text-[13px] text-danger">
          {pesan}
        </p>
      ) : null}

      {mode === 'topik' ? (
        <div className="grid gap-3 lg:grid-cols-3" data-testid="papan-fgd">
          {KOLOM.map(({ status, ikon: Ikon, kosong }) => {
            const isi = topik.filter((t) => t.status === status);
            return (
              <section
                key={status}
                aria-label={LABEL[status]}
                className="flex min-w-0 flex-col gap-2 rounded-xl border border-default bg-subtle p-3"
              >
                <h2 className="flex items-center gap-2 px-1 text-[13px] font-semibold text-primary">
                  <Ikon className="size-4 text-secondary" aria-hidden="true" />
                  {LABEL[status]}
                  <span className="font-normal text-tertiary tabular-nums">{isi.length}</span>
                </h2>
                {isi.length ? (
                  <ul className="grid gap-2">
                    {isi.map((t) => (
                      <li
                        key={t.id}
                        className="flex flex-col gap-1.5 rounded-lg border border-default bg-panel p-3"
                      >
                        <p className="text-[14px] leading-5 font-medium text-primary">{t.judul}</p>
                        {t.tanggal_fgd || t.narasumber ? (
                          <p className="text-[12px] text-secondary">
                            {[
                              t.tanggal_fgd ? formatTanggalPendek(t.tanggal_fgd) : null,
                              t.narasumber || null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        ) : null}
                        {t.hasil || t.latar ? (
                          <p className="line-clamp-2 text-[12px] leading-4 text-tertiary">
                            {t.hasil || t.latar}
                          </p>
                        ) : null}
                        <div className="flex items-center gap-1">
                          {t.sumber_tautan ? (
                            <a
                              href={t.sumber_tautan}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-w-0 items-center gap-1 text-[12px] text-secondary hover:underline"
                            >
                              <span className="truncate">{t.sumber || 'Sumber'}</span>
                              <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                            </a>
                          ) : null}
                          {bolehTulis ? (
                            <span className="ml-auto flex gap-0.5">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Sunting ${t.judul}`}
                                onClick={() => setForm(t)}
                              >
                                <Pencil aria-hidden="true" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Hapus ${t.judul}`}
                                loading={sibuk === t.id}
                                onClick={() => void hapus(t)}
                              >
                                <Trash2 aria-hidden="true" />
                              </Button>
                            </span>
                          ) : null}
                        </div>
                      </li>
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
            <p className="text-[12px] text-tertiary">
              Belum dapat memuat: {sumberGagal.join(', ')}. Dicoba lagi otomatis.
            </p>
          ) : null}
          {tampil.length === 0 ? (
            <Empty className="min-h-[220px] border border-default">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Newspaper aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>
                  {berita.length ? 'Tidak ada berita yang cocok' : 'Umpan berita belum termuat'}
                </EmptyTitle>
                <EmptyDescription>
                  {berita.length ? 'Ganti tema atau kata kunci.' : 'Muat ulang beberapa saat lagi.'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul
              className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-default bg-panel"
              data-testid="fgd-umpan"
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
                        className="shrink-0"
                        aria-label={
                          sudah ? `${b.judul} sudah diusulkan` : `Usulkan jadi topik: ${b.judul}`
                        }
                        onClick={() =>
                          setForm({
                            judul: b.judul.slice(0, 300),
                            latar: b.cuplikan,
                            sumber_tautan: b.tautan,
                            sumber: b.sumber,
                          })
                        }
                      >
                        <MessagesSquare aria-hidden="true" />
                        <span className="hidden sm:inline">
                          {sudah ? 'Sudah diusulkan' : 'Usulkan topik'}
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
      <FormTopik
        key={form && 'id' in form ? form.id : form ? `baru-${form.sumber_tautan ?? ''}` : 'tutup'}
        awal={form}
        onTutup={(ok) => {
          setForm(null);
          if (ok) {
            setMode('topik');
            router.refresh();
          }
        }}
      />
    </div>
  );
}
