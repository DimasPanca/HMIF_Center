'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useId, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Radar,
  ScanSearch,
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
}

const LABEL_FORMAT: Record<string, string> = {
  ONLINE: 'Daring',
  OFFLINE: 'Luring',
  HIBRIDA: 'Hibrida',
};

/** Ringkasan kolom detail yang terisi (ADR-085), untuk baris daftar. */
function ringkasDetail(l: LombaTampil): string[] {
  return [
    l.format ? (LABEL_FORMAT[l.format] ?? l.format) : '',
    l.lokasi ?? '',
    l.biaya ? `Biaya: ${l.biaya}` : '',
    l.hadiah ? `Hadiah: ${l.hadiah}` : '',
    l.pelaksanaan_teks || (l.pelaksanaan ? `Pelaksanaan ${l.pelaksanaan}` : ''),
    l.sasaran ? `Peserta: ${l.sasaran}` : '',
  ].filter(Boolean);
}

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
            open={ringkasDetail(nilai as unknown as LombaTampil).length > 0 || !!nilai.buka_daftar}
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
 * Info lomba per bulan (Internal: akademik; Minat dan Bakat: non-akademik). Tabel mengikuti kolom
 * contoh pemilik dan bisa diekspor ke Excel dengan gaya yang sama.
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
  bulan: string;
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
        ? `${r.baru} lomba baru ditambahkan dari ${r.ditemukan} temuan. Cek bulan lain bila tenggatnya bukan bulan ini.`
        : `Tidak ada lomba baru (${r.ditemukan} temuan sudah ada di daftar).`,
    );
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
            className="min-w-36 text-center text-[14px] font-medium text-primary tabular-nums"
            aria-live="polite"
          >
            {namaBulan(bulan)}
          </p>
          <Button asChild variant="outline" size="icon-sm">
            <Link href={`${dasarHref}&bulan=${geserBulan(bulan, 1)}`} aria-label="Bulan berikutnya">
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a
              href={`/api/lomba/ekspor?jenis=${jenis}&bulan=${bulan}`}
              download
              data-testid="lomba-ekspor"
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
          ? 'Lomba skala nasional dari infolomba.id dan berita, diperbarui setiap hari.'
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

      {data.length === 0 ? (
        <Empty className="min-h-[240px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Trophy aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada lomba bertenggat {namaBulan(bulan)}</EmptyTitle>
            <EmptyDescription>
              {bolehTulis
                ? 'Tekan "Cari lomba terbaru" untuk mengambil dari internet, atau pilih bulan lain.'
                : 'Pilih bulan lain. Daftar ini diperbarui otomatis setiap hari.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div
          data-kartu-hp
          className="relative overflow-x-auto rounded-xl border border-default bg-panel"
        >
          <table
            className="w-full min-w-[980px] border-collapse text-[13px]"
            data-testid="lomba-tabel"
          >
            <thead className="bg-subtle text-left text-[12px] text-secondary">
              <tr className="border-b border-default">
                <th className="h-9 w-10 px-3 pl-4 font-medium">No</th>
                <th className="h-9 px-3 font-medium">Nama kegiatan</th>
                <th className="h-9 px-3 font-medium">Bidang</th>
                <th className="h-9 px-3 font-medium">Penyelenggara</th>
                <th className="h-9 px-3 font-medium">Tenggat</th>
                <th className="h-9 px-3 font-medium">Sumber</th>
                <th className="h-9 px-3 pr-4">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] align-top">
              {data.map((l, i) => (
                <Fragment key={l.id}>
                  {!l.tenggat && (i === 0 || data[i - 1]!.tenggat) ? (
                    <tr className="bg-subtle" data-testid="lomba-tanpa-tenggat">
                      <td colSpan={7} className="px-4 py-2 text-[12px] font-medium text-secondary">
                        Belum ada tenggat — buka tautannya untuk memastikan tanggal pendaftaran
                      </td>
                    </tr>
                  ) : null}
                  <tr>
                    <td className="px-3 py-2.5 pl-4 text-tertiary tabular-nums">{i + 1}</td>
                    <td className="max-w-[22rem] px-3 py-2.5">
                      <a
                        href={l.tautan}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-start gap-1 font-medium text-primary hover:underline"
                      >
                        {l.nama}
                        <ExternalLink
                          className="mt-0.5 size-3.5 shrink-0 text-tertiary"
                          aria-hidden="true"
                        />
                      </a>
                      <p className="mt-0.5 text-[12px] text-tertiary">
                        {l.kategori}
                        {l.keterangan ? ` · ${l.keterangan}` : ''}
                      </p>
                      {ringkasDetail(l).length ? (
                        <p className="mt-0.5 text-[12px] text-secondary" data-testid="lomba-detail">
                          {ringkasDetail(l).join(' · ')}
                        </p>
                      ) : null}
                      {l.tautan_panduan ? (
                        <a
                          href={l.tautan_panduan}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[12px] text-accent hover:underline"
                        >
                          Panduan
                        </a>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 text-secondary" data-label="Bidang">
                      <span>{l.bidang || '-'}</span>
                    </td>
                    <td className="px-3 py-2.5 text-secondary" data-label="Penyelenggara">
                      <span>{l.penyelenggara || '-'}</span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap" data-label="Tenggat">
                      <span className="grid gap-0.5">
                        {l.tenggat ? (
                          <DeadlineBadge
                            deadline={l.tenggat}
                            hariIni={hariIni}
                            className="text-[12px]"
                          />
                        ) : (
                          <span className="text-tertiary">-</span>
                        )}
                        {l.tenggat_teks ? (
                          <span className="text-[12px] text-tertiary">{l.tenggat_teks}</span>
                        ) : null}
                      </span>
                    </td>
                    <td className="px-3 py-2.5" data-label="Sumber">
                      <StatusSumber l={l} />
                    </td>
                    <td className="px-3 py-2.5 pr-4" data-label="">
                      {bolehTulis ? (
                        <div className="flex justify-end gap-1">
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
                        </div>
                      ) : null}
                    </td>
                  </tr>
                </Fragment>
              ))}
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
