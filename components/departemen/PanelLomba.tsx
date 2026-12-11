'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useId, useMemo, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Radar,
  ScanSearch,
  Search,
  Sparkles,
  Trophy,
  Trash2,
  X,
} from 'lucide-react';

import { DeadlineBadge } from '@/components/shared/DeadlineBadge';
import { Badge } from '@/components/ui/badge';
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

import {
  KELOMPOK_LOMBA,
  kelompokLomba,
  type KodeKelompokLomba,
} from '@/lib/departemen/kelompok-lomba';
import type { DrafLomba } from '@/lib/radar/urai-ekstrak';

import { panggil } from './aksi';
import { DialogEkstrakLomba } from './DialogEkstrakLomba';
import { PanelSumberIg } from './PanelSumberIg';

interface Validasi {
  putusan: 'LULUS' | 'PERLU_CEK_MANUAL' | 'DITOLAK';
  alasan: { pesan: string }[];
  /** Diisi radar otomatis (ADR-073): situs asal, mis. "infolomba.id". */
  asal?: string;
}

interface RingkasRadar {
  baru: number;
  ditemukan: number;
  sumberGagal: string[];
}

export interface LombaTampil {
  id: string;
  nama: string;
  kategori: string;
  bidang: string;
  penyelenggara: string;
  keterangan: string;
  tenggat: string | null;
  tenggat_teks: string;
  tautan: string;
  catatan: string;
  status: 'MANUAL' | 'KANDIDAT_AI' | 'TERVERIFIKASI' | 'DITOLAK';
  validasi: Validasi | null;
  buka_daftar?: string | null;
  pelaksanaan?: string | null;
  pelaksanaan_teks?: string | null;
  biaya?: string | null;
  hadiah?: string | null;
  format?: string | null;
  lokasi?: string | null;
  sasaran?: string | null;
  tema?: string | null;
  tautan_panduan?: string | null;
  edisi?: string | null;
  dibuat_pada?: string;
}

const LABEL_FORMAT: Record<string, string> = {
  ONLINE: 'Daring',
  OFFLINE: 'Luring',
  HIBRIDA: 'Hibrida',
};

/** Biaya untuk chip: "Gratis" atau "Berbayar" (nominal lengkap di Detail). */
function biayaSingkat(biaya: string | null | undefined): string {
  if (!biaya) return '';
  return /gratis|free|tanpa biaya|rp\s*0\b/i.test(biaya) ? 'Gratis' : 'Berbayar';
}

/** Baris Detail yang terisi saja (ADR-085). */
function barisDetail(l: LombaTampil): [string, string][] {
  const pelaksanaan = l.pelaksanaan_teks || l.pelaksanaan || '';
  return (
    [
      ['Ringkasan', l.keterangan],
      ['Hadiah', l.hadiah ?? ''],
      ['Biaya', l.biaya ?? ''],
      [
        'Pendaftaran',
        [l.buka_daftar ? `buka ${l.buka_daftar}` : '', l.tenggat_teks].filter(Boolean).join(' · '),
      ],
      ['Pelaksanaan', pelaksanaan],
      [
        'Format',
        [l.format ? (LABEL_FORMAT[l.format] ?? l.format) : '', l.lokasi ?? '']
          .filter(Boolean)
          .join(' · '),
      ],
      ['Peserta', l.sasaran ?? ''],
      ['Tema', l.tema ?? ''],
      ['Edisi', l.edisi ?? ''],
      ['Catatan', l.catatan],
    ] as [string, string][]
  ).filter(([, v]) => v.trim() !== '');
}

type Urutan = 'TENGGAT' | 'BARU' | 'NAMA';

/** Kolom di bagian "Detail lomba" form: terisi → bagian itu terbuka. */
const KOLOM_DETAIL_FORM = [
  'buka_daftar',
  'pelaksanaan',
  'pelaksanaan_teks',
  'biaya',
  'hadiah',
  'format',
  'lokasi',
  'sasaran',
  'tema',
  'tautan_panduan',
  'edisi',
] as const;

const BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const namaBulan = (b: string) => `${BULAN[Number(b.slice(5, 7)) - 1]} ${b.slice(0, 4)}`;
function geserBulan(b: string, n: number) {
  const d = new Date(Date.UTC(Number(b.slice(0, 4)), Number(b.slice(5, 7)) - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const KOSONG = {
  nama: '',
  kategori: 'Nasional',
  bidang: '',
  penyelenggara: '',
  keterangan: '',
  tenggat: '',
  tenggat_teks: '',
  tautan: '',
  catatan: '',
  buka_daftar: '',
  pelaksanaan: '',
  pelaksanaan_teks: '',
  biaya: '',
  hadiah: '',
  format: '',
  lokasi: '',
  sasaran: '',
  tema: '',
  tautan_panduan: '',
  edisi: '',
};

/** Nilai form dari lomba tersimpan: kolom kosong (null) menjadi ''. */
function nilaiDari(l: LombaTampil): typeof KOSONG {
  const n = { ...KOSONG };
  for (const k of Object.keys(KOSONG) as (keyof typeof KOSONG)[]) {
    const v = (l as unknown as Record<string, unknown>)[k];
    if (typeof v === 'string') n[k] = v;
  }
  return n;
}

export function FormLomba({
  jenis,
  awal,
  isian,
  onTutup,
}: {
  jenis: string;
  awal: LombaTampil | null | 'baru';
  /** Draf dari poster/link yang dibaca AI (ADR-082); hanya untuk lomba baru. */
  isian?: DrafLomba | null;
  onTutup: (tersimpan: boolean) => void;
}) {
  const id = useId();
  const sunting = awal && awal !== 'baru' ? awal : null;
  const [nilai, setNilai] = useState(() =>
    sunting
      ? nilaiDari(sunting)
      : isian
        ? nilaiDari(isian as unknown as LombaTampil)
        : { ...KOSONG, kategori: jenis === 'NON_AKADEMIK' ? 'Regional' : KOSONG.kategori },
  );
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const ubah = (k: keyof typeof KOSONG, v: string) => setNilai((n) => ({ ...n, [k]: v }));

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    const badan = {
      jenis,
      ...Object.fromEntries(Object.keys(KOSONG).map((k) => [k, nilai[k as keyof typeof KOSONG]])),
    };
    const h = sunting
      ? await panggil(`/api/lomba/${sunting.id}`, 'PUT', badan)
      : await panggil('/api/lomba', 'POST', badan);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  const kolom = (
    k: keyof typeof KOSONG,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`${id}-${k}`}>{label}</Label>
      <Input
        id={`${id}-${k}`}
        value={nilai[k]}
        onChange={(e) => ubah(k, e.target.value)}
        {...props}
      />
    </div>
  );

  return (
    <Dialog open={awal !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-lomba">
          <DialogHeader>
            <DialogTitle>{sunting ? 'Sunting lomba' : 'Tambah lomba'}</DialogTitle>
            <DialogDescription>
              Tautan wajib halaman resmi pendaftaran supaya bisa dicek ulang.
            </DialogDescription>
          </DialogHeader>
          {isian && !sunting ? (
            <p
              role="status"
              className="rounded-md bg-subtle px-3 py-2 text-[13px] text-secondary"
              data-testid="lomba-isian-ai"
            >
              <Sparkles aria-hidden="true" className="mr-1 inline size-4 align-[-3px]" />
              Diisi AI dari poster/link. Cek nama, tenggat, dan link daftar sebelum menyimpan.
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {kolom('nama', 'Nama kegiatan', {
                maxLength: 300,
                placeholder:
                  jenis === 'NON_AKADEMIK'
                    ? 'Mis. Turnamen Futsal Mahasiswa se-Banten 2026'
                    : 'Mis. Data Slayer 4.0 — Machine Learning Competition',
              })}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-kategori`}>Kategori</Label>
              <Select
                id={`${id}-kategori`}
                placeholder={null}
                value={nilai.kategori}
                onChange={(e) => ubah('kategori', e.target.value)}
              >
                {['Internasional', 'Nasional', 'Regional', 'Lokal'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </Select>
            </div>
            {kolom('bidang', 'Bidang', {
              maxLength: 200,
              placeholder:
                jenis === 'NON_AKADEMIK' ? 'Mis. Olahraga / Futsal' : 'Mis. Machine Learning / AI',
            })}
            {kolom('penyelenggara', 'Penyelenggara', { maxLength: 300 })}
            {kolom('tautan', 'Link pendaftaran', {
              type: 'url',
              maxLength: 1000,
              placeholder: 'https://…',
            })}
            {kolom('tenggat', 'Tanggal tenggat', { type: 'date' })}
            {kolom('tenggat_teks', 'Tenggat (teks dari sumber)', {
              maxLength: 200,
              placeholder: '8 Nov 2026, 23.59 WIB (Batch 1)',
            })}
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-keterangan`}>Keterangan</Label>
              <Textarea
                id={`${id}-keterangan`}
                rows={3}
                maxLength={3000}
                value={nilai.keterangan}
                onChange={(e) => ubah('keterangan', e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">{kolom('catatan', 'Catatan', { maxLength: 2000 })}</div>
          </div>
          <details
            className="rounded-md border border-default px-3 py-2"
            open={KOLOM_DETAIL_FORM.some((k) => !!nilai[k])}
          >
            <summary className="cursor-pointer text-[13px] font-medium text-secondary">
              Detail lomba
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {kolom('buka_daftar', 'Buka pendaftaran', { type: 'date' })}
              {kolom('pelaksanaan', 'Tanggal pelaksanaan', { type: 'date' })}
              {kolom('pelaksanaan_teks', 'Pelaksanaan (teks dari sumber)', {
                maxLength: 200,
                placeholder: 'Final 20–21 Feb 2027',
              })}
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-format`}>Format</Label>
                <Select
                  id={`${id}-format`}
                  placeholder="Belum diketahui"
                  value={nilai.format}
                  onChange={(e) => ubah('format', e.target.value)}
                >
                  {Object.entries(LABEL_FORMAT).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>
              {kolom('lokasi', 'Lokasi', { maxLength: 200 })}
              {kolom('biaya', 'Biaya pendaftaran', {
                maxLength: 200,
                placeholder: 'Gratis / Rp100.000 per tim',
              })}
              {kolom('hadiah', 'Hadiah', { maxLength: 500 })}
              {kolom('sasaran', 'Sasaran peserta', {
                maxLength: 300,
                placeholder: 'Mahasiswa D3/S1 se-Indonesia',
              })}
              {kolom('tema', 'Tema', { maxLength: 300 })}
              {kolom('edisi', 'Edisi', { maxLength: 50, placeholder: '2027 / ke-5' })}
              <div className="sm:col-span-2">
                {kolom('tautan_panduan', 'Link panduan (guidebook)', {
                  type: 'url',
                  maxLength: 1000,
                  placeholder: 'https://…',
                })}
              </div>
            </div>
          </details>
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

function StatusSumber({ l }: { l: LombaTampil }) {
  if (l.status === 'TERVERIFIKASI') {
    return (
      <Badge variant="outline" tone="success">
        <BadgeCheck data-slot="badge-icon" aria-hidden="true" />
        Terverifikasi
      </Badge>
    );
  }
  if (l.status === 'KANDIDAT_AI') {
    return (
      <Badge
        variant="outline"
        tone="info"
        title={l.validasi?.asal ? `Sumber: ${l.validasi.asal}` : undefined}
      >
        <Radar data-slot="badge-icon" aria-hidden="true" />
        Data otomatis
      </Badge>
    );
  }
  if (!l.validasi) return <Badge variant="outline">Belum dicek</Badge>;
  const v = l.validasi;
  const tone = v.putusan === 'LULUS' ? 'success' : v.putusan === 'DITOLAK' ? 'danger' : 'warning';
  const label =
    v.putusan === 'LULUS' ? 'Sumber cocok' : v.putusan === 'DITOLAK' ? 'Tidak cocok' : 'Cek manual';
  return (
    <Badge
      variant="outline"
      tone={tone}
      title={v.alasan.map((a) => a.pesan).join(' ') || undefined}
    >
      <ScanSearch data-slot="badge-icon" aria-hidden="true" />
      {label}
    </Badge>
  );
}

/**
 * Info lomba (Internal: akademik; Minat dan Bakat: non-akademik). Bawaan "Mendatang" (`bulan` null): semua lomba
 * yang masih buka, bisa dicari, disaring per jenis, dan diurutkan; "Per bulan" untuk ekspor Excel.
 */
export function PanelLomba({
  jenis,
  data,
  bulan,
  hariIni,
  bolehTulis,
  dasarHref,
}: {
  jenis: 'AKADEMIK' | 'NON_AKADEMIK';
  data: readonly LombaTampil[];
  /** `YYYY-MM` = tampilan per bulan; `null` = semua lomba mendatang. */
  bulan: string | null;
  hariIni: string;
  bolehTulis: boolean;
  dasarHref: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState<LombaTampil | null | 'baru'>(null);
  const [isian, setIsian] = useState<DrafLomba | null>(null);
  const [ekstrak, setEkstrak] = useState(false);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);

  const [info, setInfo] = useState<string | null>(null);
  const [cari, setCari] = useState('');
  const [kelompok, setKelompok] = useState<KodeKelompokLomba | 'SEMUA'>('SEMUA');
  const [urut, setUrut] = useState<Urutan>('TENGGAT');
  const [terbuka, setTerbuka] = useState<ReadonlySet<string>>(new Set());
  const idDetail = useId();
  const bulanEkspor = bulan ?? hariIni.slice(0, 7);

  const berkelompok = useMemo(() => data.map((l) => ({ l, k: kelompokLomba(l) })), [data]);
  const jumlah = useMemo(() => {
    const n = new Map<KodeKelompokLomba, number>();
    for (const { k } of berkelompok) n.set(k, (n.get(k) ?? 0) + 1);
    return n;
  }, [berkelompok]);
  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    const r = berkelompok
      .filter(({ k }) => kelompok === 'SEMUA' || k === kelompok)
      .filter(
        ({ l }) =>
          !q ||
          [l.nama, l.penyelenggara, l.bidang, l.keterangan, l.tema ?? '']
            .join(' ')
            .toLowerCase()
            .includes(q),
      )
      .map(({ l, k }) => ({ l, k }));
    if (urut === 'BARU')
      r.sort((x, y) => (y.l.dibuat_pada ?? '').localeCompare(x.l.dibuat_pada ?? ''));
    else if (urut === 'NAMA') r.sort((x, y) => x.l.nama.localeCompare(y.l.nama, 'id'));
    else
      r.sort(
        (x, y) =>
          (x.l.tenggat ?? '9999').localeCompare(y.l.tenggat ?? '9999') ||
          x.l.nama.localeCompare(y.l.nama, 'id'),
      );
    return r;
  }, [berkelompok, kelompok, cari, urut]);
  const labelKelompok = (k: KodeKelompokLomba) =>
    KELOMPOK_LOMBA.find((x) => x.kode === k)?.label ?? '';
  const tanpaTenggat = tampil.filter(({ l }) => !l.tenggat).length;
  function alihDetail(id: string) {
    setTerbuka((s) => {
      const b = new Set(s);
      if (b.has(id)) b.delete(id);
      else b.add(id);
      return b;
    });
  }

  async function aksi(id: string, jalur: string, method: 'POST' | 'DELETE') {
    setSibuk(`${id}:${jalur}`);
    setPesan(null);
    const h = await panggil<Validasi>(`/api/lomba/${id}${jalur}`, method);
    setSibuk(null);
    if (!h.ok) setPesan(h.pesan);
    router.refresh();
  }

  async function cariOtomatis() {
    setSibuk('radar');
    setPesan(null);
    setInfo(null);
    const h = await panggil<RingkasRadar>('/api/lomba/radar', 'POST');
    setSibuk(null);
    if (!h.ok) return setPesan(h.pesan);
    const r = h.data;
    setInfo(
      r.baru > 0
        ? `${r.baru} lomba baru ditambahkan dari ${r.ditemukan} temuan.`
        : `Tidak ada lomba baru (${r.ditemukan} temuan sudah ada di daftar).`,
    );
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Tampilan daftar"
            className="inline-flex rounded-lg border border-default bg-subtle p-0.5 text-[13px]"
          >
            {[
              { label: 'Mendatang', href: dasarHref, aktif: bulan === null },
              {
                label: 'Per bulan',
                href: `${dasarHref}&bulan=${bulanEkspor}`,
                aktif: bulan !== null,
              },
            ].map((t) => (
              <Link
                key={t.label}
                href={t.href}
                aria-current={t.aktif ? 'page' : undefined}
                className={`rounded-md px-3 py-1 font-medium transition-colors ${
                  t.aktif ? 'bg-panel text-primary shadow-xs' : 'text-secondary hover:text-primary'
                }`}
                data-testid={`lomba-tampilan-${t.aktif ? 'aktif' : 'lain'}`}
              >
                {t.label}
              </Link>
            ))}
          </div>
          {bulan ? (
            <div className="flex items-center gap-1" role="group" aria-label="Pilih bulan">
              <Button asChild variant="outline" size="icon-sm">
                <Link
                  href={`${dasarHref}&bulan=${geserBulan(bulan, -1)}`}
                  aria-label="Bulan sebelumnya"
                >
                  <ChevronLeft aria-hidden="true" />
                </Link>
              </Button>
              <p
                className="min-w-32 text-center text-[14px] font-medium text-primary tabular-nums"
                aria-live="polite"
              >
                {namaBulan(bulan)}
              </p>
              <Button asChild variant="outline" size="icon-sm">
                <Link
                  href={`${dasarHref}&bulan=${geserBulan(bulan, 1)}`}
                  aria-label="Bulan berikutnya"
                >
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a
              href={`/api/lomba/ekspor?jenis=${jenis}&bulan=${bulanEkspor}`}
              download
              data-testid="lomba-ekspor"
              title={`Ekspor lomba bertenggat ${namaBulan(bulanEkspor)}`}
            >
              <Download aria-hidden="true" />
              Ekspor Excel
            </a>
          </Button>
          {bolehTulis ? (
            <>
              <Button
                variant="outline"
                size="sm"
                loading={sibuk === 'radar'}
                onClick={() => void cariOtomatis()}
                title="Ambil lomba terbaru dari infolomba.id dan berita"
                data-testid="lomba-radar"
              >
                <Radar aria-hidden="true" />
                Cari lomba terbaru
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEkstrak(true)}
                title="Unggah poster atau tempel link Instagram, AI mengisi form-nya"
                data-testid="lomba-ekstrak"
              >
                <Sparkles aria-hidden="true" />
                Dari poster / link
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setIsian(null);
                  setForm('baru');
                }}
                data-testid="lomba-tambah"
              >
                <Plus aria-hidden="true" />
                Tambah lomba
              </Button>
            </>
          ) : null}
        </div>
      </div>
      <p className="text-[12px] text-tertiary">
        {jenis === 'AKADEMIK'
          ? 'Lomba dari Instagram, infolomba.id, dan berita, diperbarui setiap hari.'
          : 'Lomba di Banten, Jabodetabek, sampai Bandung (e-sport dan lomba daring dari mana saja), diperbarui setiap hari.'}{' '}
        Buka tautannya sebelum disebarkan, lalu tandai terverifikasi atau tolak.
      </p>
      {bolehTulis ? <PanelSumberIg /> : null}
      {sibuk === 'radar' ? (
        <p role="status" className="text-[13px] text-secondary">
          Mencari lomba di internet. Biasanya butuh sekitar satu menit…
        </p>
      ) : null}
      {info ? (
        <p role="status" className="text-[13px] text-success">
          {info}
        </p>
      ) : null}
      {pesan ? (
        <p role="alert" className="text-[13px] text-danger">
          {pesan}
        </p>
      ) : null}

      {data.length > 0 ? (
        <div className="flex flex-col gap-2" data-testid="lomba-saring">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-tertiary"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                placeholder="Cari nama, penyelenggara, tema…"
                aria-label="Cari lomba"
                className="h-8 pl-8 text-[13px]"
                data-testid="lomba-cari"
              />
            </div>
            <Select
              value={urut}
              onChange={(e) => setUrut(e.target.value as Urutan)}
              aria-label="Urutkan lomba"
              className="h-8 w-auto text-[13px] sm:ml-auto"
              data-testid="lomba-urut"
            >
              <option value="TENGGAT">Tenggat terdekat</option>
              <option value="BARU">Baru ditambahkan</option>
              <option value="NAMA">Nama A–Z</option>
            </Select>
          </div>
          <div role="group" aria-label="Saring jenis lomba" className="flex flex-wrap gap-1.5">
            {[
              { kode: 'SEMUA' as const, label: 'Semua', n: data.length },
              ...KELOMPOK_LOMBA.map((k) => ({ ...k, n: jumlah.get(k.kode) ?? 0 })).filter(
                (k) => k.n > 0,
              ),
            ].map((k) => (
              <button
                key={k.kode}
                type="button"
                aria-pressed={kelompok === k.kode}
                onClick={() => setKelompok(k.kode)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors ${
                  kelompok === k.kode
                    ? 'border-[var(--primary)] bg-[var(--primary-subtle)] text-primary'
                    : 'border-default bg-panel text-secondary hover:text-primary'
                }`}
                data-testid={`lomba-kelompok-${k.kode}`}
              >
                {k.label}
                <span className="text-tertiary tabular-nums">{k.n}</span>
              </button>
            ))}
          </div>
          <p className="text-[12px] text-tertiary" aria-live="polite">
            {tampil.length} lomba
            {bulan ? ` bertenggat ${namaBulan(bulan)}` : ' masih buka'}
            {tanpaTenggat ? ` · ${tanpaTenggat} belum ada tenggat` : ''}
          </p>
        </div>
      ) : null}

      {tampil.length === 0 ? (
        <Empty className="min-h-[240px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Trophy aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>
              {data.length > 0
                ? 'Tidak ada lomba yang cocok'
                : bulan
                  ? `Belum ada lomba bertenggat ${namaBulan(bulan)}`
                  : 'Belum ada lomba yang masih buka'}
            </EmptyTitle>
            <EmptyDescription>
              {data.length > 0
                ? 'Ubah kata kunci atau pilih jenis lain.'
                : bolehTulis
                  ? 'Tekan "Ambil sekarang" di Sumber Instagram atau "Cari lomba terbaru".'
                  : 'Daftar ini diperbarui otomatis setiap hari.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div
          data-kartu-hp
          className="relative overflow-x-auto rounded-xl border border-default bg-panel"
        >
          <table
            className="w-full min-w-[760px] border-collapse text-[13px]"
            data-testid="lomba-tabel"
          >
            <thead className="bg-subtle text-left text-[12px] text-secondary">
              <tr className="border-b border-default">
                <th className="h-9 w-10 px-3 pl-4 font-medium">No</th>
                <th className="h-9 px-3 font-medium">Lomba</th>
                <th className="h-9 w-44 px-3 font-medium">Tenggat</th>
                <th className="h-9 w-36 px-3 font-medium">Sumber</th>
                <th className="h-9 px-3 pr-4">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] align-top">
              {tampil.map(({ l, k }, i) => {
                const buka = terbuka.has(l.id);
                const detail = barisDetail(l);
                const biaya = biayaSingkat(l.biaya);
                const pisahTanpaTenggat =
                  urut === 'TENGGAT' && !l.tenggat && (i === 0 || tampil[i - 1]!.l.tenggat);
                return (
                  <Fragment key={l.id}>
                    {pisahTanpaTenggat ? (
                      <tr className="bg-subtle" data-testid="lomba-tanpa-tenggat">
                        <th
                          colSpan={5}
                          scope="colgroup"
                          className="px-4 py-2 text-left text-[12px] font-medium text-secondary"
                        >
                          Belum ada tenggat — buka tautannya untuk memastikan tanggal pendaftaran
                        </th>
                      </tr>
                    ) : null}
                    <tr>
                      <td className="px-3 py-3 pl-4 text-tertiary tabular-nums">{i + 1}</td>
                      <td className="max-w-[30rem] px-3 py-3" data-label="Lomba">
                        <div className="min-w-0">
                          <a
                            href={l.tautan}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="line-clamp-2 font-medium text-primary hover:underline"
                            title={l.nama}
                          >
                            {l.nama}
                            <ExternalLink
                              className="ml-1 inline size-3.5 align-[-2px] text-tertiary"
                              aria-hidden="true"
                            />
                          </a>
                          <p className="mt-0.5 truncate text-[12px] text-tertiary">
                            {[l.penyelenggara, l.bidang, l.kategori].filter(Boolean).join(' · ')}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1" data-testid="lomba-detail">
                            <Badge variant="outline" className="rounded-md">
                              {labelKelompok(k)}
                            </Badge>
                            {biaya ? (
                              <Badge
                                variant="outline"
                                className="rounded-md"
                                title={l.biaya ?? undefined}
                              >
                                {biaya}
                              </Badge>
                            ) : null}
                            {l.format ? (
                              <Badge variant="outline" className="rounded-md">
                                {LABEL_FORMAT[l.format] ?? l.format}
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3" data-label="Tenggat">
                        <span className="grid gap-0.5">
                          {l.tenggat ? (
                            <DeadlineBadge
                              deadline={l.tenggat}
                              hariIni={hariIni}
                              className="text-[12px]"
                            />
                          ) : (
                            <span className="text-[12px] text-tertiary">Belum ada</span>
                          )}
                          {l.tenggat_teks ? (
                            <span
                              className="line-clamp-1 text-[12px] text-tertiary"
                              title={l.tenggat_teks}
                            >
                              {l.tenggat_teks}
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="px-3 py-3" data-label="Sumber">
                        <StatusSumber l={l} />
                      </td>
                      <td className="px-3 py-3 pr-4" data-label="">
                        <div className="flex justify-end gap-1">
                          {detail.length || l.tautan_panduan ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-expanded={buka}
                              aria-controls={`${idDetail}-${l.id}`}
                              onClick={() => alihDetail(l.id)}
                              data-testid="lomba-buka-detail"
                            >
                              Detail
                              <ChevronDown
                                className={`transition-transform ${buka ? 'rotate-180' : ''}`}
                                aria-hidden="true"
                              />
                            </Button>
                          ) : null}
                          {bolehTulis ? (
                            <>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                title="Cek sumber"
                                aria-label={`Cek sumber ${l.nama}`}
                                loading={sibuk === `${l.id}:/cek`}
                                onClick={() => void aksi(l.id, '/cek', 'POST')}
                              >
                                <ScanSearch aria-hidden="true" />
                              </Button>
                              {l.status !== 'TERVERIFIKASI' ? (
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  title="Tandai terverifikasi"
                                  aria-label={`Tandai ${l.nama} terverifikasi`}
                                  loading={sibuk === `${l.id}:/verifikasi`}
                                  onClick={() => void aksi(l.id, '/verifikasi', 'POST')}
                                >
                                  <BadgeCheck aria-hidden="true" />
                                </Button>
                              ) : null}
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                title="Sunting"
                                aria-label={`Sunting ${l.nama}`}
                                onClick={() => setForm(l)}
                              >
                                <Pencil aria-hidden="true" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                title={
                                  l.status === 'KANDIDAT_AI'
                                    ? 'Tolak (tidak akan diambil lagi)'
                                    : 'Hapus'
                                }
                                aria-label={`${l.status === 'KANDIDAT_AI' ? 'Tolak' : 'Hapus'} ${l.nama}`}
                                loading={sibuk === `${l.id}:`}
                                onClick={() => void aksi(l.id, '', 'DELETE')}
                              >
                                {l.status === 'KANDIDAT_AI' ? (
                                  <X aria-hidden="true" />
                                ) : (
                                  <Trash2 aria-hidden="true" />
                                )}
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                    {buka ? (
                      <tr id={`${idDetail}-${l.id}`} className="bg-subtle">
                        <td colSpan={5} className="px-4 py-3 sm:pl-14">
                          <dl
                            className="grid gap-x-8 gap-y-2 text-[13px] sm:grid-cols-[8rem_1fr]"
                            data-testid="lomba-isi-detail"
                          >
                            {detail.map(([label, nilai]) => (
                              <Fragment key={label}>
                                <dt className="text-tertiary">{label}</dt>
                                <dd className="whitespace-pre-line text-secondary">{nilai}</dd>
                              </Fragment>
                            ))}
                            {l.tautan_panduan ? (
                              <>
                                <dt className="text-tertiary">Panduan</dt>
                                <dd>
                                  <a
                                    href={l.tautan_panduan}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-accent hover:underline"
                                  >
                                    Buka guidebook
                                  </a>
                                </dd>
                              </>
                            ) : null}
                          </dl>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {form !== null ? (
        <FormLomba
          jenis={jenis}
          awal={form}
          isian={isian}
          onTutup={(tersimpan) => {
            setForm(null);
            setIsian(null);
            if (tersimpan) router.refresh();
          }}
        />
      ) : null}
      {ekstrak ? (
        <DialogEkstrakLomba
          jenis={jenis}
          onTutup={() => setEkstrak(false)}
          onHasil={(draf) => {
            setEkstrak(false);
            setIsian(draf);
            setForm('baru');
          }}
        />
      ) : null}
    </div>
  );
}
