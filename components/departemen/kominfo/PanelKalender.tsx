'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  geserBulan,
  INFO_JENIS,
  JENIS_HARI,
  kejadianBulan,
  kejadianMendatang,
  selBulan,
  type HariPenting,
  type JenisHari,
  type KejadianHari,
} from '@/lib/departemen/kominfo/kalender-murni';
import { cn } from '@/lib/utils';
import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';
import { LABEL_FORMAT, type IdeTampil } from './FormIde';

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
const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

/** Titik warna per jenis; teks tetap pakai warna teks (identitas tidak bergantung warna saja). */
const TITIK: Record<JenisHari, string> = {
  LIBUR_NASIONAL: 'bg-[var(--danger)]',
  CUTI_BERSAMA: 'bg-[var(--warning)]',
  PERINGATAN_NASIONAL: 'bg-[var(--primary)]',
  INTERNASIONAL: 'bg-[var(--info)]',
  TEKNOLOGI: 'bg-[var(--success)]',
};

const labelBulan = (b: string) => `${NAMA_BULAN[Number(b.slice(5, 7)) - 1]} ${b.slice(0, 4)}`;

function FormHari({
  awal,
  onTutup,
}: {
  awal: HariPenting | { tanggal: string } | null;
  onTutup: (ok: boolean) => void;
}) {
  const id = useId();
  const sunting = awal && 'id' in awal ? awal : null;
  const [n, setN] = useState(() => ({
    tanggal: sunting?.berulang
      ? `${new Date().getFullYear()}${sunting.tanggal.slice(4)}`
      : (awal?.tanggal ?? ''),
    berulang: sunting?.berulang ?? false,
    nama: sunting?.nama ?? '',
    jenis: (sunting?.jenis ?? 'TEKNOLOGI') as JenisHari,
    catatan: sunting?.catatan ?? '',
    sumber: sunting?.sumber ?? '',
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
      ? await panggil(`/api/departemen/kominfo/hari/${sunting.id}`, 'PUT', n)
      : await panggil('/api/departemen/kominfo/hari', 'POST', n);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  async function hapus() {
    if (!sunting) return;
    setProses(true);
    const h = await panggil(`/api/departemen/kominfo/hari/${sunting.id}`, 'DELETE');
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  return (
    <Dialog open={awal !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-lg">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-hari">
          <DialogHeader>
            <DialogTitle>{sunting ? 'Sunting hari penting' : 'Tambah hari penting'}</DialogTitle>
            <DialogDescription>
              Hari keagamaan berpindah tiap tahun: masukkan per tahun sesuai SKB 3 Menteri.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-nama`}>Nama</Label>
              <Input
                id={`${id}-nama`}
                value={n.nama}
                maxLength={200}
                onChange={(e) => ubah('nama', e.target.value)}
                placeholder="Mis. Hari Internet Aman Sedunia"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tanggal`}>Tanggal</Label>
              <Input
                id={`${id}-tanggal`}
                type="date"
                value={n.tanggal}
                onChange={(e) => ubah('tanggal', e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-jenis`}>Jenis</Label>
              <Select
                id={`${id}-jenis`}
                placeholder={null}
                value={n.jenis}
                onChange={(e) => ubah('jenis', e.target.value as JenisHari)}
              >
                {JENIS_HARI.map((j) => (
                  <option key={j} value={j}>
                    {INFO_JENIS[j].label}
                  </option>
                ))}
              </Select>
            </div>
            <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
              <Checkbox
                checked={n.berulang}
                onChange={(e) => ubah('berulang', e.currentTarget.checked)}
              />
              Berulang setiap tahun di tanggal yang sama
            </label>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-catatan`}>Catatan</Label>
              <Input
                id={`${id}-catatan`}
                value={n.catatan}
                maxLength={500}
                onChange={(e) => ubah('catatan', e.target.value)}
                placeholder="Ide konten, tema…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-sumber`}>Sumber</Label>
              <Input
                id={`${id}-sumber`}
                value={n.sumber}
                maxLength={200}
                onChange={(e) => ubah('sumber', e.target.value)}
                placeholder="SKB 3 Menteri 2028…"
              />
            </div>
          </div>
          {galat ? (
            <p role="alert" className="text-[13px] text-danger">
              {galat}
            </p>
          ) : null}
          <DialogFooter className="sm:justify-between">
            {sunting ? (
              <Button
                variant="ghost"
                disabled={proses}
                onClick={() => void hapus()}
                className="text-danger"
              >
                <Trash2 aria-hidden="true" />
                Hapus
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="outline" disabled={proses} onClick={() => onTutup(false)}>
                Batal
              </Button>
              <Button type="submit" loading={proses}>
                Simpan
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BarisKejadian({
  k,
  bolehTulis,
  onSunting,
}: {
  k: KejadianHari;
  bolehTulis: boolean;
  onSunting: () => void;
}) {
  return (
    <li className="flex items-start gap-3 py-2">
      <span className="w-14 shrink-0 text-[12px] font-medium text-secondary tabular-nums">
        {formatTanggalPendek(k.pada).replace(/\s\d{4}$/, '')}
      </span>
      <span
        className={cn('mt-1.5 size-2 shrink-0 rounded-full', TITIK[k.jenis])}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] leading-5 font-medium text-primary">{k.nama}</span>
        <span className="block text-[12px] text-tertiary">
          {INFO_JENIS[k.jenis].label}
          {k.catatan ? ` · ${k.catatan}` : ''}
        </span>
      </span>
      {bolehTulis ? (
        <Button variant="ghost" size="icon-sm" aria-label={`Sunting ${k.nama}`} onClick={onSunting}>
          <Pencil aria-hidden="true" />
        </Button>
      ) : null}
    </li>
  );
}

export function PanelKalender({
  data,
  ide,
  bulan,
  hariIni,
  bolehTulis,
}: {
  data: readonly HariPenting[];
  ide: readonly IdeTampil[];
  bulan: string;
  hariIni: string;
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [jenisAktif, setJenisAktif] = useState<Set<JenisHari>>(() => new Set(JENIS_HARI));
  const [form, setForm] = useState<HariPenting | { tanggal: string } | null>(null);

  const saring = useMemo(() => data.filter((h) => jenisAktif.has(h.jenis)), [data, jenisAktif]);
  const kejadian = useMemo(() => kejadianBulan(saring, bulan), [saring, bulan]);
  const mendatang = useMemo(() => kejadianMendatang(saring, hariIni, 30), [saring, hariIni]);
  const terjadwal = useMemo(
    () => ide.filter((i) => i.tanggal_rencana?.startsWith(bulan) && i.status !== 'BATAL'),
    [ide, bulan],
  );
  const perTanggal = useMemo(() => {
    const m = new Map<string, { hari: KejadianHari[]; konten: IdeTampil[] }>();
    for (const k of kejadian) {
      const e = m.get(k.pada) ?? { hari: [], konten: [] };
      e.hari.push(k);
      m.set(k.pada, e);
    }
    for (const i of terjadwal) {
      const e = m.get(i.tanggal_rencana!) ?? { hari: [], konten: [] };
      e.konten.push(i);
      m.set(i.tanggal_rencana!, e);
    }
    return m;
  }, [kejadian, terjadwal]);
  const asli = (k: KejadianHari) => data.find((h) => h.id === k.id) ?? null;

  const toggle = (j: JenisHari) =>
    setJenisAktif((s) => {
      const b = new Set(s);
      if (b.has(j)) b.delete(j);
      else b.add(j);
      return b.size ? b : new Set(JENIS_HARI);
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon-sm">
            <Link
              href={`/ruang/kominfo?tab=kalender&bulan=${geserBulan(bulan, -1)}`}
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft aria-hidden="true" />
            </Link>
          </Button>
          <h2
            className="min-w-36 text-center text-[15px] font-semibold text-primary"
            aria-live="polite"
          >
            {labelBulan(bulan)}
          </h2>
          <Button asChild variant="outline" size="icon-sm">
            <Link
              href={`/ruang/kominfo?tab=kalender&bulan=${geserBulan(bulan, 1)}`}
              aria-label="Bulan berikutnya"
            >
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
          {bulan !== hariIni.slice(0, 7) ? (
            <Button asChild variant="ghost" size="sm">
              <Link href="/ruang/kominfo?tab=kalender">Bulan ini</Link>
            </Button>
          ) : null}
        </div>
        <div
          className="flex flex-wrap gap-1.5 lg:ml-auto"
          role="group"
          aria-label="Saring jenis hari"
        >
          {JENIS_HARI.map((j) => (
            <button
              key={j}
              type="button"
              aria-pressed={jenisAktif.has(j)}
              onClick={() => toggle(j)}
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors duration-fast motion-reduce:transition-none',
                jenisAktif.has(j)
                  ? 'border-default bg-panel text-primary'
                  : 'border-dashed border-default text-tertiary',
              )}
            >
              <span
                className={cn('size-2 rounded-full', TITIK[j], !jenisAktif.has(j) && 'opacity-40')}
                aria-hidden="true"
              />
              {INFO_JENIS[j].label}
            </button>
          ))}
        </div>
        {bolehTulis ? (
          <Button
            size="sm"
            onClick={() => setForm({ tanggal: `${bulan}-01` })}
            data-testid="hari-tambah"
          >
            <Plus aria-hidden="true" />
            Tambah hari
          </Button>
        ) : null}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div
          className="overflow-hidden rounded-xl border border-default bg-panel"
          data-testid="kalender-bulan"
        >
          <div className="grid grid-cols-7 border-b border-default bg-subtle">
            {HARI.map((h, i) => (
              <div
                key={h}
                className={cn(
                  'px-2 py-1.5 text-center text-[12px] font-medium',
                  i === 6 ? 'text-danger' : 'text-secondary',
                )}
              >
                {h}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {selBulan(bulan).map((t, i) => {
              const isi = t ? perTanggal.get(t) : undefined;
              const libur = isi?.hari.some((k) => k.jenis === 'LIBUR_NASIONAL');
              return (
                <div
                  key={t ?? `kosong-${i}`}
                  className={cn(
                    'min-h-16 border-r border-b border-subtle p-1 sm:min-h-24 sm:p-1.5 [&:nth-child(7n)]:border-r-0',
                    !t && 'bg-subtle/60',
                  )}
                >
                  {t ? (
                    <>
                      <span
                        className={cn(
                          'inline-flex size-6 items-center justify-center rounded-full text-[12px] tabular-nums',
                          t === hariIni
                            ? 'bg-[var(--primary)] font-semibold text-[var(--text-inverse)]'
                            : libur || i % 7 === 6
                              ? 'font-semibold text-danger'
                              : 'text-secondary',
                        )}
                        aria-label={formatTanggalPendek(t)}
                      >
                        {Number(t.slice(8))}
                      </span>
                      <ul className="mt-0.5 hidden gap-0.5 sm:grid">
                        {isi?.hari.slice(0, 3).map((k) => (
                          <li
                            key={k.id}
                            className="flex items-start gap-1 text-[11px] leading-4 text-primary"
                            title={`${k.nama} · ${INFO_JENIS[k.jenis].label}`}
                          >
                            <span
                              className={cn('mt-1 size-1.5 shrink-0 rounded-full', TITIK[k.jenis])}
                              aria-hidden="true"
                            />
                            <span className="line-clamp-2">{k.nama}</span>
                          </li>
                        ))}
                        {isi?.konten.slice(0, 2).map((c) => (
                          <li
                            key={c.id}
                            className="flex items-start gap-1 rounded bg-[var(--primary-subtle)] px-1 text-[11px] leading-4 text-primary"
                            title={`Konten: ${c.judul}`}
                          >
                            <CalendarClock className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                            <span className="line-clamp-1">{c.judul}</span>
                          </li>
                        ))}
                        {isi && isi.hari.length + isi.konten.length > 5 ? (
                          <li className="text-[11px] text-tertiary">
                            +{isi.hari.length + isi.konten.length - 5} lagi
                          </li>
                        ) : null}
                      </ul>
                      {isi ? (
                        <span
                          className="mt-1 flex flex-wrap gap-0.5 sm:hidden"
                          aria-label={`${isi.hari.length + isi.konten.length} acara`}
                        >
                          {isi.hari.slice(0, 4).map((k) => (
                            <span
                              key={k.id}
                              className={cn('size-1.5 rounded-full', TITIK[k.jenis])}
                            />
                          ))}
                          {isi.konten.length ? (
                            <span className="size-1.5 rounded-full bg-[var(--text-secondary)]" />
                          ) : null}
                        </span>
                      ) : null}
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <section
            aria-labelledby="judul-bulan-ini"
            className="rounded-xl border border-default bg-panel px-4 py-3"
          >
            <h3 id="judul-bulan-ini" className="text-[13px] font-semibold text-primary">
              {labelBulan(bulan)}
              <span className="ml-1.5 font-normal text-tertiary tabular-nums">
                {kejadian.length}
              </span>
            </h3>
            {kejadian.length ? (
              <ul
                className="divide-y divide-[var(--border-subtle)]"
                data-testid="daftar-hari-bulan"
              >
                {kejadian.map((k) => (
                  <BarisKejadian
                    key={`${k.id}-${k.pada}`}
                    k={k}
                    bolehTulis={bolehTulis}
                    onSunting={() => setForm(asli(k))}
                  />
                ))}
              </ul>
            ) : (
              <p className="py-2 text-[13px] text-tertiary">Tidak ada hari penting di bulan ini.</p>
            )}
          </section>
          {terjadwal.length ? (
            <section
              aria-labelledby="judul-terjadwal"
              className="rounded-xl border border-default bg-panel px-4 py-3"
            >
              <h3 id="judul-terjadwal" className="text-[13px] font-semibold text-primary">
                Konten terjadwal
              </h3>
              <ul className="mt-1 grid gap-1.5">
                {terjadwal.map((c) => (
                  <li key={c.id} className="flex min-w-0 items-center gap-2 text-[13px]">
                    <span className="w-14 shrink-0 text-[12px] text-secondary tabular-nums">
                      {formatTanggalPendek(c.tanggal_rencana!).replace(/\s\d{4}$/, '')}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-primary">{c.judul}</span>
                    <Badge variant="outline">{LABEL_FORMAT[c.format]}</Badge>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {bulan === hariIni.slice(0, 7) && mendatang.length ? (
            <section
              aria-labelledby="judul-mendatang"
              className="rounded-xl border border-default bg-panel px-4 py-3"
            >
              <h3 id="judul-mendatang" className="text-[13px] font-semibold text-primary">
                30 hari ke depan
              </h3>
              <p className="text-[12px] text-tertiary">
                Siapkan kontennya minimal sepekan sebelumnya.
              </p>
              <ul className="divide-y divide-[var(--border-subtle)]">
                {mendatang.slice(0, 8).map((k) => (
                  <BarisKejadian
                    key={`m-${k.id}-${k.pada}`}
                    k={k}
                    bolehTulis={false}
                    onSunting={() => undefined}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      <FormHari
        key={form && 'id' in form ? form.id : form ? `baru-${form.tanggal}` : 'tutup'}
        awal={form}
        onTutup={(ok) => {
          setForm(null);
          if (ok) router.refresh();
        }}
      />
    </div>
  );
}
