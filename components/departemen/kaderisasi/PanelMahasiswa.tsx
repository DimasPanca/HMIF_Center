'use client';

import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  GraduationCap,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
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

import { panggil } from '../aksi';

type Status = 'AKTIF' | 'LULUS' | 'CUTI' | 'KELUAR';

export interface MahasiswaTampil {
  nim: string;
  nama: string;
  tahun_masuk: number;
  status: Status;
  catatan: string;
}

export interface RingkasTampil {
  total: number;
  perAngkatan: { tahun: number; aktif: number; lainnya: number }[];
}

const LABEL_STATUS: Record<
  Status,
  { label: string; tone: 'success' | 'info' | 'warning' | 'neutral' }
> = {
  AKTIF: { label: 'Aktif', tone: 'success' },
  LULUS: { label: 'Lulus', tone: 'info' },
  CUTI: { label: 'Cuti', tone: 'warning' },
  KELUAR: { label: 'Keluar', tone: 'neutral' },
};

const PER_HALAMAN = 50;

/** Batang per angkatan: satu ukuran (jumlah mahasiswa), satu warna; status non-aktif ditumpuk abu. */
function GrafikAngkatan({
  ringkas,
  pilih,
  onPilih,
}: {
  ringkas: RingkasTampil;
  pilih: number | null;
  onPilih: (t: number | null) => void;
}) {
  const maks = Math.max(1, ...ringkas.perAngkatan.map((a) => a.aktif + a.lainnya));
  return (
    <section
      aria-labelledby="judul-angkatan"
      className="rounded-xl border border-default bg-panel p-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="judul-angkatan" className="text-[14px] font-semibold text-primary">
          Mahasiswa per angkatan
        </h2>
        <p className="text-[12px] text-tertiary">
          <span className="font-semibold text-primary tabular-nums">{ringkas.total}</span> mahasiswa
        </p>
      </div>
      <div className="mt-4 flex h-36 items-end gap-2" role="group" aria-label="Saring per angkatan">
        {ringkas.perAngkatan.map((a) => {
          const jumlah = a.aktif + a.lainnya;
          const aktif = pilih === a.tahun;
          return (
            <button
              key={a.tahun}
              type="button"
              aria-pressed={aktif}
              title={`Angkatan ${a.tahun}: ${a.aktif} aktif, ${a.lainnya} lainnya`}
              onClick={() => onPilih(aktif ? null : a.tahun)}
              className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
            >
              <span className="text-[12px] font-medium text-secondary tabular-nums">{jumlah}</span>
              <span
                className="flex w-full max-w-12 flex-col justify-end gap-[2px]"
                style={{ height: `${(jumlah / maks) * 100}%` }}
              >
                {a.lainnya ? (
                  <span
                    className="w-full rounded-t-[4px] bg-[var(--border-control)]"
                    style={{ flexGrow: a.lainnya }}
                  />
                ) : null}
                <span
                  className={`w-full bg-[var(--primary)] transition-opacity duration-fast motion-reduce:transition-none ${a.lainnya ? '' : 'rounded-t-[4px]'} ${pilih !== null && !aktif ? 'opacity-40' : 'group-hover:opacity-85'}`}
                  style={{ flexGrow: Math.max(a.aktif, 0.0001) }}
                />
              </span>
              <span
                className={`text-[12px] tabular-nums ${aktif ? 'font-semibold text-primary' : 'text-tertiary'}`}
              >
                {a.tahun}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-[var(--primary)]" aria-hidden="true" />
          Aktif
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-[var(--border-control)]" aria-hidden="true" />
          Lulus, cuti, atau keluar
        </span>
        <span className="text-tertiary">Klik batang untuk menyaring tabel.</span>
      </p>
    </section>
  );
}

function FormImpor({ buka, onTutup }: { buka: boolean; onTutup: (ok: boolean) => void }) {
  const id = useId();
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [hasil, setHasil] = useState<{
    baru: number;
    diperbarui: number;
    dilewati: { baris: number; alasan: string }[];
  } | null>(null);

  async function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    try {
      const r = await fetch('/api/departemen/kaderisasi/mahasiswa/impor', {
        method: 'POST',
        body: new FormData(e.currentTarget),
      });
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean;
        data?: typeof hasil;
        error?: { message?: string };
      } | null;
      if (!r.ok || !j?.ok || !j.data)
        return setGalat(j?.error?.message ?? 'Impor gagal. Coba lagi.');
      setHasil(j.data);
    } catch {
      setGalat('Tidak dapat terhubung ke server.');
    } finally {
      setProses(false);
    }
  }

  const tutup = () => {
    const ok = hasil !== null;
    setHasil(null);
    setGalat(null);
    onTutup(ok);
  };

  return (
    <Dialog open={buka} onOpenChange={(b) => !b && !proses && tutup()}>
      <DialogContent className="max-w-lg">
        {hasil ? (
          <div className="grid gap-4" data-testid="impor-hasil">
            <DialogHeader>
              <DialogTitle>Impor selesai</DialogTitle>
              <DialogDescription>
                {hasil.baru} mahasiswa baru, {hasil.diperbarui} diperbarui
                {hasil.dilewati.length ? `, ${hasil.dilewati.length} baris dilewati` : ''}.
              </DialogDescription>
            </DialogHeader>
            {hasil.dilewati.length ? (
              <ul className="max-h-48 overflow-y-auto rounded-lg border border-default text-[13px]">
                {hasil.dilewati.map((d) => (
                  <li
                    key={d.baris}
                    className="flex gap-3 border-b border-subtle px-3 py-1.5 last:border-0"
                  >
                    <span className="w-14 shrink-0 text-tertiary tabular-nums">
                      Baris {d.baris}
                    </span>
                    <span className="text-secondary">{d.alasan}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <DialogFooter>
              <Button onClick={tutup}>Selesai</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-impor">
            <DialogHeader>
              <DialogTitle>Impor data mahasiswa</DialogTitle>
              <DialogDescription>
                Excel (.xlsx) dengan kolom <strong>Nama</strong>, <strong>NIM</strong>, dan{' '}
                <strong>Tahun Masuk</strong>. Urutan kolom bebas. NIM yang sudah ada diperbarui,
                tidak digandakan.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-berkas`}>Berkas Excel</Label>
              <Input
                id={`${id}-berkas`}
                name="berkas"
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="h-auto py-1.5"
              />
            </div>
            {galat ? (
              <p role="alert" className="text-[13px] text-danger">
                {galat}
              </p>
            ) : null}
            <DialogFooter>
              <Button variant="outline" disabled={proses} onClick={tutup}>
                Batal
              </Button>
              <Button type="submit" loading={proses}>
                <Upload aria-hidden="true" />
                Impor
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function FormMahasiswa({
  awal,
  onTutup,
}: {
  awal: MahasiswaTampil | 'baru' | null;
  onTutup: (ok: boolean) => void;
}) {
  const id = useId();
  const sunting = awal && awal !== 'baru' ? awal : null;
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setProses(true);
    setGalat(null);
    const h = await panggil('/api/departemen/kaderisasi/mahasiswa', 'POST', {
      nim: sunting?.nim ?? f.get('nim'),
      nama: f.get('nama'),
      tahun_masuk: f.get('tahun_masuk'),
      status: f.get('status'),
      catatan: f.get('catatan') ?? '',
    });
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  return (
    <Dialog open={awal !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-lg">
        <form
          key={sunting?.nim ?? 'baru'}
          onSubmit={kirim}
          className="grid gap-4"
          noValidate
          data-testid="form-mahasiswa"
        >
          <DialogHeader>
            <DialogTitle>{sunting ? `Sunting ${sunting.nama}` : 'Tambah mahasiswa'}</DialogTitle>
            <DialogDescription>
              NIM menjadi kunci; NIM tidak dapat diubah setelah tersimpan.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-nim`}>NIM</Label>
              <Input
                id={`${id}-nim`}
                name="nim"
                inputMode="numeric"
                maxLength={12}
                defaultValue={sunting?.nim ?? ''}
                disabled={Boolean(sunting)}
                placeholder="3337260001"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tahun`}>Tahun masuk</Label>
              <Input
                id={`${id}-tahun`}
                name="tahun_masuk"
                type="number"
                min={1990}
                defaultValue={sunting?.tahun_masuk ?? new Date().getFullYear()}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-nama`}>Nama lengkap</Label>
              <Input
                id={`${id}-nama`}
                name="nama"
                maxLength={200}
                defaultValue={sunting?.nama ?? ''}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-status`}>Status</Label>
              <Select
                id={`${id}-status`}
                name="status"
                placeholder={null}
                defaultValue={sunting?.status ?? 'AKTIF'}
              >
                {(Object.keys(LABEL_STATUS) as Status[]).map((s) => (
                  <option key={s} value={s}>
                    {LABEL_STATUS[s].label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-catatan`}>Catatan</Label>
              <Input
                id={`${id}-catatan`}
                name="catatan"
                maxLength={500}
                defaultValue={sunting?.catatan ?? ''}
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

export function PanelMahasiswa({
  data,
  ringkas,
  bolehTulis,
}: {
  data: readonly MahasiswaTampil[];
  ringkas: RingkasTampil;
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [cari, setCari] = useState('');
  const [angkatan, setAngkatan] = useState<number | null>(null);
  const [status, setStatus] = useState<'' | Status>('');
  const [halaman, setHalaman] = useState(0);
  const [impor, setImpor] = useState(false);
  const [form, setForm] = useState<MahasiswaTampil | 'baru' | null>(null);
  const [hapus, setHapus] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);

  const saring = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return data.filter(
      (m) =>
        (angkatan === null || m.tahun_masuk === angkatan) &&
        (!status || m.status === status) &&
        (!q || m.nama.toLowerCase().includes(q) || m.nim.includes(q)),
    );
  }, [data, cari, angkatan, status]);
  const jumlahHalaman = Math.max(1, Math.ceil(saring.length / PER_HALAMAN));
  const hal = Math.min(halaman, jumlahHalaman - 1);
  const tampil = saring.slice(hal * PER_HALAMAN, (hal + 1) * PER_HALAMAN);

  async function hapusSatu(m: MahasiswaTampil) {
    setHapus(m.nim);
    const h = await panggil(`/api/departemen/kaderisasi/mahasiswa/${m.nim}`, 'DELETE');
    setHapus(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  const tombol = bolehTulis ? (
    <div className="flex gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => setImpor(true)}
        data-testid="mahasiswa-impor"
      >
        <FileSpreadsheet aria-hidden="true" />
        Impor Excel
      </Button>
      <Button size="sm" onClick={() => setForm('baru')} data-testid="mahasiswa-tambah">
        <Plus aria-hidden="true" />
        Tambah
      </Button>
    </div>
  ) : null;

  const dialog = (
    <>
      <FormImpor
        buka={impor}
        onTutup={(ok) => {
          setImpor(false);
          if (ok) router.refresh();
        }}
      />
      <FormMahasiswa
        awal={form}
        onTutup={(ok) => {
          setForm(null);
          if (ok) router.refresh();
        }}
      />
    </>
  );

  if (data.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <Empty className="min-h-[280px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GraduationCap aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Data mahasiswa belum diisi</EmptyTitle>
            <EmptyDescription>
              Impor Excel berisi Nama, NIM, dan Tahun Masuk. Data ini hanya terlihat oleh
              Kaderisasi, Ketua, dan Wakil, dan tidak pernah dikirim ke AI.
            </EmptyDescription>
          </EmptyHeader>
          {tombol ? <div className="mt-2 flex justify-center">{tombol}</div> : null}
        </Empty>
        {dialog}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <GrafikAngkatan
        ringkas={ringkas}
        pilih={angkatan}
        onPilih={(t) => {
          setAngkatan(t);
          setHalaman(0);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-tertiary"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Cari nama atau NIM"
            value={cari}
            onChange={(e) => {
              setCari(e.target.value);
              setHalaman(0);
            }}
            placeholder="Cari nama atau NIM…"
            className="h-8 pl-8 text-[13px]"
          />
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <Select
            aria-label="Saring angkatan"
            placeholder={null}
            value={angkatan === null ? '' : String(angkatan)}
            onChange={(e) => {
              setAngkatan(e.target.value ? Number(e.target.value) : null);
              setHalaman(0);
            }}
            className="h-8 w-full text-[13px] sm:w-40"
          >
            <option value="">Semua angkatan</option>
            {ringkas.perAngkatan.map((a) => (
              <option key={a.tahun} value={a.tahun}>
                Angkatan {a.tahun}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Saring status"
            placeholder={null}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status);
              setHalaman(0);
            }}
            className="h-8 w-full text-[13px] sm:w-36"
          >
            <option value="">Semua status</option>
            {(Object.keys(LABEL_STATUS) as Status[]).map((s) => (
              <option key={s} value={s}>
                {LABEL_STATUS[s].label}
              </option>
            ))}
          </Select>
        </div>
        <div className="sm:ml-auto">{tombol}</div>
      </div>
      {pesan ? (
        <p role="alert" className="text-[13px] text-danger">
          {pesan}
        </p>
      ) : null}

      <div
        data-kartu-hp
        className="relative overflow-x-auto rounded-xl border border-default bg-panel"
      >
        <table
          className="w-full min-w-[640px] border-collapse text-[13px]"
          data-testid="mahasiswa-tabel"
        >
          <thead className="bg-subtle text-left text-[12px] text-secondary">
            <tr className="border-b border-default">
              <th className="h-9 px-3 pl-4 font-medium">Nama</th>
              <th className="h-9 px-3 font-medium">NIM</th>
              <th className="h-9 px-3 font-medium">Angkatan</th>
              <th className="h-9 px-3 font-medium">Status</th>
              {bolehTulis ? (
                <th className="h-9 px-3 pr-4">
                  <span className="sr-only">Aksi</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {tampil.map((m) => (
              <tr key={m.nim}>
                <td className="px-3 py-2 pl-4">
                  <p className="font-medium text-primary">{m.nama}</p>
                  {m.catatan ? <p className="text-[12px] text-tertiary">{m.catatan}</p> : null}
                </td>
                <td className="px-3 py-2 text-secondary" data-label="NIM">
                  <span className="font-mono text-[12px] tabular-nums">{m.nim}</span>
                </td>
                <td className="px-3 py-2 text-secondary tabular-nums" data-label="Angkatan">
                  <span>{m.tahun_masuk}</span>
                </td>
                <td className="px-3 py-2" data-label="Status">
                  <Badge variant="soft" tone={LABEL_STATUS[m.status].tone}>
                    {LABEL_STATUS[m.status].label}
                  </Badge>
                </td>
                {bolehTulis ? (
                  <td className="px-3 py-2 pr-4" data-label="">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Sunting ${m.nama}`}
                        onClick={() => setForm(m)}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Hapus ${m.nama}`}
                        loading={hapus === m.nim}
                        onClick={() => void hapusSatu(m)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        {tampil.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-tertiary">
            Tidak ada mahasiswa yang cocok.
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3 text-[13px] text-secondary">
        <span className="tabular-nums">
          {saring.length ? `${hal * PER_HALAMAN + 1}–${hal * PER_HALAMAN + tampil.length}` : 0} dari{' '}
          {saring.length}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Halaman sebelumnya"
            disabled={hal === 0}
            onClick={() => setHalaman(hal - 1)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="px-2 tabular-nums">
            {hal + 1} / {jumlahHalaman}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Halaman berikutnya"
            disabled={hal >= jumlahHalaman - 1}
            onClick={() => setHalaman(hal + 1)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      {dialog}
    </div>
  );
}
