'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { Download, FileText, FolderArchive, Trash2, Upload } from 'lucide-react';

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
import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';

type Jenis = 'SPONSOR' | 'STUDI_BANDING' | 'COMPANY_VISIT';

export interface ArsipTampil {
  id: string;
  jenis: Jenis;
  judul: string;
  tujuan: string;
  tanggal: string | null;
  nama_berkas: string;
  ukuran: number;
  pengunggah: string | null;
  created_at: string;
}

export const LABEL_JENIS: Record<Jenis, string> = {
  SPONSOR: 'Proposal Sponsor',
  STUDI_BANDING: 'Proposal Studi Banding',
  COMPANY_VISIT: 'Proposal Company Visit',
};

const ukuran = (b: number) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;

function FormUnggah({ buka, onTutup }: { buka: boolean; onTutup: (ok: boolean) => void }) {
  const id = useId();
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    try {
      const r = await fetch('/api/departemen/eksternal/arsip', {
        method: 'POST',
        body: new FormData(e.currentTarget),
      });
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (!r.ok || !j?.ok) return setGalat(j?.error?.message ?? 'Unggahan gagal. Coba lagi.');
      onTutup(true);
    } catch {
      setGalat('Tidak dapat terhubung ke server.');
    } finally {
      setProses(false);
    }
  }

  return (
    <Dialog open={buka} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-lg">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-arsip">
          <DialogHeader>
            <DialogTitle>Unggah arsip proposal</DialogTitle>
            <DialogDescription>
              PDF atau Word (.docx), maksimal 15 MB. Tersimpan privat, hanya untuk pengurus
              Eksternal, Ketua, dan Wakil.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-jenis`}>Jenis</Label>
              <Select id={`${id}-jenis`} name="jenis" placeholder={null} defaultValue="SPONSOR">
                {(Object.keys(LABEL_JENIS) as Jenis[]).map((j) => (
                  <option key={j} value={j}>
                    {LABEL_JENIS[j]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-judul`}>Judul</Label>
              <Input
                id={`${id}-judul`}
                name="judul"
                maxLength={300}
                placeholder="Mis. Proposal Sponsorship Informatics Festival 2027…"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-tujuan`}>Ditujukan ke</Label>
                <Input
                  id={`${id}-tujuan`}
                  name="tujuan"
                  maxLength={300}
                  placeholder="Nama perusahaan atau kampus…"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-tanggal`}>Tanggal</Label>
                <Input id={`${id}-tanggal`} name="tanggal" type="date" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-berkas`}>Berkas</Label>
              <Input
                id={`${id}-berkas`}
                name="berkas"
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="h-auto py-1.5"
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
              Unggah
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PanelArsip({
  data,
  bolehTulis,
}: {
  data: readonly ArsipTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [saring, setSaring] = useState<'SEMUA' | Jenis>('SEMUA');
  const [hapus, setHapus] = useState<string | null>(null);
  const tampil = saring === 'SEMUA' ? data : data.filter((a) => a.jenis === saring);

  async function hapusSatu(id: string) {
    setHapus(id);
    await panggil(`/api/departemen/eksternal/arsip/${id}`, 'DELETE');
    setHapus(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select
          aria-label="Saring jenis proposal"
          placeholder={null}
          value={saring}
          onChange={(e) => setSaring(e.target.value as typeof saring)}
          className="h-8 w-56 text-[13px]"
        >
          <option value="SEMUA">Semua jenis ({data.length})</option>
          {(Object.keys(LABEL_JENIS) as Jenis[]).map((j) => (
            <option key={j} value={j}>
              {LABEL_JENIS[j]} ({data.filter((a) => a.jenis === j).length})
            </option>
          ))}
        </Select>
        {bolehTulis ? (
          <Button size="sm" onClick={() => setBuka(true)} data-testid="arsip-unggah">
            <Upload aria-hidden="true" />
            Unggah proposal
          </Button>
        ) : null}
      </div>
      {tampil.length === 0 ? (
        <Empty className="min-h-[240px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FolderArchive aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada arsip proposal</EmptyTitle>
            <EmptyDescription>
              Simpan proposal sponsor, studi banding, dan company visit di sini supaya kabinet
              berikutnya bisa memakainya lagi.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul
          className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-default bg-panel"
          data-testid="arsip-daftar"
        >
          {tampil.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-secondary">
                <FileText className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-primary">{a.judul}</p>
                <p className="truncate text-[12px] text-tertiary">
                  {[
                    a.tujuan,
                    a.tanggal ? formatTanggalPendek(a.tanggal) : null,
                    a.nama_berkas,
                    ukuran(a.ukuran),
                    a.pengunggah ? `oleh ${a.pengunggah}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <Badge variant="outline" className="hidden sm:inline-flex">
                {LABEL_JENIS[a.jenis]}
              </Badge>
              <Button asChild variant="outline" size="icon-sm">
                <a
                  href={`/api/departemen/eksternal/arsip/${a.id}`}
                  aria-label={`Unduh ${a.judul}`}
                  download
                >
                  <Download aria-hidden="true" />
                </a>
              </Button>
              {bolehTulis ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Hapus ${a.judul}`}
                  loading={hapus === a.id}
                  onClick={() => void hapusSatu(a.id)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <FormUnggah
        buka={buka}
        onTutup={(ok) => {
          setBuka(false);
          if (ok) router.refresh();
        }}
      />
    </div>
  );
}
