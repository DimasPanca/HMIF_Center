'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  ExternalLink,
  GraduationCap,
  Plus,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Users,
} from 'lucide-react';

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
import { cn } from '@/lib/utils';
import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';
import { FormLomba } from '../PanelLomba';

export interface KandidatTampil {
  id: string;
  nama: string;
  bidang: string;
  penyelenggara: string;
  tenggat: string;
  sisa_hari: number;
  tautan: string;
  tepercaya: string | null;
  tema_teknologi: boolean;
}

type Status = 'DIPILIH' | 'BERJALAN' | 'SELESAI' | 'BATAL';

export interface MentoringTampil {
  id: string;
  bulan: string;
  lomba_id: string;
  lomba: string;
  penyelenggara: string;
  tenggat: string | null;
  tautan: string;
  alasan: string;
  pembimbing: string;
  status: Status;
  jumlah_tim: number;
  hasil: string;
  pemilih: string | null;
}

const INFO_STATUS: Record<
  Status,
  { label: string; tone: 'primary' | 'warning' | 'success' | 'neutral' }
> = {
  DIPILIH: { label: 'Dipilih', tone: 'primary' },
  BERJALAN: { label: 'Mentoring berjalan', tone: 'warning' },
  SELESAI: { label: 'Selesai', tone: 'success' },
  BATAL: { label: 'Batal', tone: 'neutral' },
};

const NAMA_BULAN = [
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
const labelBulan = (b: string) => `${NAMA_BULAN[Number(b.slice(5, 7)) - 1]} ${b.slice(0, 4)}`;

function DialogPilih({
  lomba,
  onTutup,
}: {
  lomba: KandidatTampil | null;
  onTutup: (ok: boolean) => void;
}) {
  const id = useId();
  const [alasan, setAlasan] = useState('');
  const [pembimbing, setPembimbing] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function kirim(e: FormEvent) {
    e.preventDefault();
    if (!lomba) return;
    setProses(true);
    setGalat(null);
    const h = await panggil('/api/departemen/rnd/mentoring', 'POST', {
      lomba_id: lomba.id,
      alasan,
      pembimbing,
    });
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    setAlasan('');
    setPembimbing('');
    onTutup(true);
  }

  return (
    <Dialog open={lomba !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-lg">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-pilih-mentoring">
          <DialogHeader>
            <DialogTitle>Pilih untuk mentoring bulan ini</DialogTitle>
            <DialogDescription>
              {lomba
                ? `${lomba.nama}: tenggat ${formatTanggalPendek(lomba.tenggat)}, ${lomba.sisa_hari} hari lagi.`
                : null}{' '}
              Satu bulan hanya satu lomba.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-alasan`}>Alasan memilih</Label>
              <Textarea
                id={`${id}-alasan`}
                rows={3}
                value={alasan}
                maxLength={2000}
                onChange={(e) => setAlasan(e.target.value)}
                placeholder="Bergengsi, sesuai minat anggota, ada kategori mahasiswa baru…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-pembimbing`}>
                Pembimbing <span className="font-normal text-tertiary">(opsional)</span>
              </Label>
              <Input
                id={`${id}-pembimbing`}
                value={pembimbing}
                maxLength={200}
                onChange={(e) => setPembimbing(e.target.value)}
                placeholder="Kakak tingkat atau dosen pembimbing…"
              />
            </div>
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
              Pilih lomba ini
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DialogUbah({ m, onTutup }: { m: MentoringTampil | null; onTutup: (ok: boolean) => void }) {
  const id = useId();
  const [n, setN] = useState(() => ({
    status: m?.status ?? 'DIPILIH',
    pembimbing: m?.pembimbing ?? '',
    jumlah_tim: String(m?.jumlah_tim ?? 0),
    hasil: m?.hasil ?? '',
  }));
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function kirim(e: FormEvent) {
    e.preventDefault();
    if (!m) return;
    setProses(true);
    setGalat(null);
    const h = await panggil(`/api/departemen/rnd/mentoring/${m.id}`, 'PATCH', n);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  return (
    <Dialog open={m !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-lg">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-ubah-mentoring">
          <DialogHeader>
            <DialogTitle>Perbarui mentoring</DialogTitle>
            <DialogDescription>{m?.lomba}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-status`}>Status</Label>
              <Select
                id={`${id}-status`}
                placeholder={null}
                value={n.status}
                onChange={(e) => setN((x) => ({ ...x, status: e.target.value as Status }))}
              >
                {(Object.keys(INFO_STATUS) as Status[]).map((s) => (
                  <option key={s} value={s}>
                    {INFO_STATUS[s].label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tim`}>Jumlah tim</Label>
              <Input
                id={`${id}-tim`}
                type="number"
                min={0}
                max={100}
                value={n.jumlah_tim}
                onChange={(e) => setN((x) => ({ ...x, jumlah_tim: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-pembimbing`}>Pembimbing</Label>
              <Input
                id={`${id}-pembimbing`}
                value={n.pembimbing}
                maxLength={200}
                onChange={(e) => setN((x) => ({ ...x, pembimbing: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-hasil`}>Hasil</Label>
              <Textarea
                id={`${id}-hasil`}
                rows={3}
                value={n.hasil}
                maxLength={2000}
                onChange={(e) => setN((x) => ({ ...x, hasil: e.target.value }))}
                placeholder="Tim lolos final, juara, catatan evaluasi mentoring…"
              />
            </div>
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

export function PanelMentoring({
  kandidat,
  riwayat,
  bulanIni,
  bolehTulis,
}: {
  kandidat: readonly KandidatTampil[];
  riwayat: readonly MentoringTampil[];
  /** YYYY-MM zona Jakarta. */
  bulanIni: string;
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [pilih, setPilih] = useState<KandidatTampil | null>(null);
  const [ubah, setUbah] = useState<MentoringTampil | null>(null);
  const [tambahLomba, setTambahLomba] = useState(false);
  const [saring, setSaring] = useState<'semua' | 'unggulan'>('unggulan');
  const sekarang = riwayat.find((m) => m.bulan === bulanIni && m.status !== 'BATAL') ?? null;
  const lalu = riwayat.filter((m) => m !== sekarang);
  const unggulan = kandidat.filter((k) => k.tepercaya || k.tema_teknologi);
  const tampil = saring === 'unggulan' && unggulan.length ? unggulan : kandidat;
  const segar = () => router.refresh();

  return (
    <div className="flex flex-col gap-5">
      <section
        aria-labelledby="judul-bulan-ini"
        className={cn(
          'rounded-xl border p-4 sm:p-5',
          sekarang
            ? 'border-[var(--primary)] bg-[var(--primary-subtle)]'
            : 'border-dashed border-default bg-panel',
        )}
        data-testid="mentoring-bulan-ini"
      >
        <p className="flex items-center gap-1.5 text-[12px] font-medium tracking-wide text-secondary uppercase">
          <Target className="size-3.5" aria-hidden="true" />
          <span id="judul-bulan-ini">Lomba mentoring {labelBulan(bulanIni)}</span>
        </p>
        {sekarang ? (
          <div className="mt-2 flex flex-wrap items-start gap-4">
            <div className="min-w-0 flex-1">
              <a
                href={sekarang.tautan}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-start gap-1 text-[18px] leading-6 font-semibold text-primary hover:underline"
              >
                {sekarang.lomba}
                <ExternalLink className="mt-1 size-4 shrink-0 text-tertiary" aria-hidden="true" />
              </a>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-secondary">
                {sekarang.penyelenggara ? <span>{sekarang.penyelenggara}</span> : null}
                {sekarang.tenggat ? (
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="size-3.5" aria-hidden="true" />
                    Tenggat {formatTanggalPendek(sekarang.tenggat)}
                  </span>
                ) : null}
                {sekarang.pembimbing ? (
                  <span className="inline-flex items-center gap-1">
                    <GraduationCap className="size-3.5" aria-hidden="true" />
                    {sekarang.pembimbing}
                  </span>
                ) : null}
                {sekarang.jumlah_tim ? (
                  <span className="inline-flex items-center gap-1">
                    <Users className="size-3.5" aria-hidden="true" />
                    {sekarang.jumlah_tim} tim
                  </span>
                ) : null}
              </p>
              {sekarang.alasan ? (
                <p className="mt-2 text-[13px] leading-5 text-secondary">{sekarang.alasan}</p>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="soft" tone={INFO_STATUS[sekarang.status].tone}>
                {INFO_STATUS[sekarang.status].label}
              </Badge>
              {bolehTulis ? (
                <Button size="sm" variant="outline" onClick={() => setUbah(sekarang)}>
                  Perbarui
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="mt-2 text-[14px] leading-6 text-secondary">
            Belum ada lomba yang dipilih bulan ini. Pilih satu dari daftar di bawah; hanya lomba
            dengan tenggat minimal 15 hari lagi yang muncul.
          </p>
        )}
      </section>

      <section aria-labelledby="judul-kandidat" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="judul-kandidat" className="text-[15px] font-semibold text-primary">
            Lomba yang bisa dipilih
            <span className="ml-1.5 font-normal text-tertiary tabular-nums">{tampil.length}</span>
          </h2>
          {unggulan.length && unggulan.length !== kandidat.length ? (
            <div
              role="group"
              aria-label="Saring kandidat"
              className="inline-flex rounded-lg border border-default bg-subtle p-0.5"
            >
              {(
                [
                  ['unggulan', 'Unggulan'],
                  ['semua', 'Semua'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={saring === k}
                  onClick={() => setSaring(k)}
                  className={cn(
                    'h-7 rounded-md px-3 text-[13px] font-medium transition-colors duration-fast motion-reduce:transition-none',
                    saring === k
                      ? 'bg-panel text-primary shadow-xs'
                      : 'text-secondary hover:text-primary',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {bolehTulis ? (
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={() => setTambahLomba(true)}
              data-testid="mentoring-tambah-lomba"
            >
              <Plus aria-hidden="true" />
              Tambah lomba
            </Button>
          ) : null}
        </div>
        {tampil.length === 0 ? (
          <Empty className="min-h-[200px] border border-default">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Trophy aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Belum ada lomba bertenggat ≥ 15 hari</EmptyTitle>
              <EmptyDescription>
                Tambahkan lomba teknologi nasional (hackathon, ML, AI, web dev) dari situs resmi
                penyelenggara. Lomba yang sama juga muncul di info lomba Internal.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="mentoring-kandidat">
            {tampil.map((k) => (
              <li
                key={k.id}
                className="flex flex-col gap-2 rounded-xl border border-default bg-panel p-4"
              >
                <div className="flex flex-wrap gap-1.5">
                  {k.tepercaya ? (
                    <Badge variant="soft" tone="success">
                      <ShieldCheck className="size-3" aria-hidden="true" />
                      {k.tepercaya}
                    </Badge>
                  ) : null}
                  {k.tema_teknologi ? (
                    <Badge variant="soft" tone="info">
                      <Sparkles className="size-3" aria-hidden="true" />
                      Tema prioritas
                    </Badge>
                  ) : null}
                </div>
                <a
                  href={k.tautan}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[14px] leading-5 font-semibold text-primary hover:underline"
                >
                  {k.nama}
                </a>
                <p className="text-[12px] text-secondary">
                  {[k.bidang, k.penyelenggara].filter(Boolean).join(' · ') || '-'}
                </p>
                <div className="mt-auto flex items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[12px] text-secondary tabular-nums">
                    <CalendarClock className="size-3.5" aria-hidden="true" />
                    {formatTanggalPendek(k.tenggat)} · {k.sisa_hari} hari
                  </span>
                  {bolehTulis ? (
                    <Button
                      size="sm"
                      className="ml-auto"
                      disabled={Boolean(sekarang)}
                      title={sekarang ? 'Bulan ini sudah memilih lomba' : undefined}
                      onClick={() => setPilih(k)}
                      aria-label={`Pilih ${k.nama} untuk mentoring`}
                    >
                      Pilih
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {lalu.length ? (
        <section aria-labelledby="judul-riwayat" className="flex flex-col gap-2">
          <h2 id="judul-riwayat" className="text-[15px] font-semibold text-primary">
            Riwayat mentoring
          </h2>
          <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-default bg-panel">
            {lalu.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="w-28 shrink-0 text-[13px] font-medium text-secondary">
                  {labelBulan(m.bulan)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-primary">
                    {m.lomba}
                  </span>
                  {m.hasil ? (
                    <span className="block truncate text-[12px] text-tertiary">{m.hasil}</span>
                  ) : null}
                </span>
                <Badge variant="soft" tone={INFO_STATUS[m.status].tone}>
                  {INFO_STATUS[m.status].label}
                </Badge>
                {bolehTulis && m.status !== 'BATAL' ? (
                  <Button size="sm" variant="ghost" onClick={() => setUbah(m)}>
                    Perbarui
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <DialogPilih
        lomba={pilih}
        onTutup={(ok) => {
          setPilih(null);
          if (ok) segar();
        }}
      />
      <DialogUbah
        key={ubah?.id ?? 'tutup'}
        m={ubah}
        onTutup={(ok) => {
          setUbah(null);
          if (ok) segar();
        }}
      />
      {tambahLomba ? (
        <FormLomba
          jenis="AKADEMIK"
          awal="baru"
          onTutup={(ok) => {
            setTambahLomba(false);
            if (ok) segar();
          }}
        />
      ) : null}
    </div>
  );
}
