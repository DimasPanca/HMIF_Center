'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { ClipboardCheck, Plus, Trash2 } from 'lucide-react';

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
import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';

export interface EvaluasiTampil {
  id: string;
  departemen: string;
  tempat: string;
  tanggal: string;
  poin: string;
  catatan: string;
  pengisi: string;
  bolehHapus: boolean;
}

function FormEvaluasi({
  departemen,
  buka,
  onTutup,
}: {
  departemen: readonly { id: string; nama: string }[];
  buka: boolean;
  onTutup: (tersimpan: boolean) => void;
}) {
  const id = useId();
  const kosong = { departemen_id: '', tempat: '', tanggal: '', poin: '', catatan: '' };
  const [nilai, setNilai] = useState(kosong);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const ubah = (k: keyof typeof kosong, v: string) => setNilai((n) => ({ ...n, [k]: v }));

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    const h = await panggil('/api/departemen/internal/evaluasi', 'POST', nilai);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    setNilai(kosong);
    onTutup(true);
  }

  return (
    <Dialog open={buka} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-xl">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-evaluasi">
          <DialogHeader>
            <DialogTitle>Catat evaluasi rapat</DialogTitle>
            <DialogDescription>
              Hasilnya langsung masuk ke tabel evaluasi Departemen Internal.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-dept`}>Departemen</Label>
              <Select
                id={`${id}-dept`}
                placeholder="Pilih departemen yang rapatnya dievaluasi"
                value={nilai.departemen_id}
                onChange={(e) => ubah('departemen_id', e.target.value)}
              >
                {departemen.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nama}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tempat`}>Tempat rapat</Label>
              <Input
                id={`${id}-tempat`}
                value={nilai.tempat}
                maxLength={200}
                onChange={(e) => ubah('tempat', e.target.value)}
                placeholder="Mis. Sekretariat HMIF…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tanggal`}>Tanggal rapat</Label>
              <Input
                id={`${id}-tanggal`}
                type="date"
                value={nilai.tanggal}
                onChange={(e) => ubah('tanggal', e.target.value)}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-poin`}>Poin yang ingin disampaikan</Label>
              <Textarea
                id={`${id}-poin`}
                rows={4}
                value={nilai.poin}
                maxLength={5000}
                onChange={(e) => ubah('poin', e.target.value)}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-catatan`}>Catatan evaluasi</Label>
              <Textarea
                id={`${id}-catatan`}
                rows={3}
                value={nilai.catatan}
                maxLength={5000}
                onChange={(e) => ubah('catatan', e.target.value)}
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
              Simpan evaluasi
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PanelEvaluasi({
  data,
  departemen,
  bolehTulis,
}: {
  data: readonly EvaluasiTampil[];
  departemen: readonly { id: string; nama: string }[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [hapus, setHapus] = useState<string | null>(null);

  async function hapusSatu(id: string) {
    setHapus(id);
    const h = await panggil(`/api/departemen/internal/evaluasi/${id}`, 'DELETE');
    setHapus(null);
    if (h.ok) router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] text-secondary">
          <span className="font-medium text-primary tabular-nums">{data.length}</span> catatan
          evaluasi periode ini
        </p>
        {bolehTulis ? (
          <Button size="sm" onClick={() => setBuka(true)} data-testid="evaluasi-tambah">
            <Plus aria-hidden="true" />
            Catat evaluasi
          </Button>
        ) : null}
      </div>

      {data.length === 0 ? (
        <Empty className="min-h-[240px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ClipboardCheck aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada evaluasi rapat</EmptyTitle>
            <EmptyDescription>
              {bolehTulis
                ? 'Catat hasil pengamatan rapat departemen lain lewat tombol "Catat evaluasi".'
                : 'Anggota Departemen Internal belum mencatat evaluasi.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div data-kartu-hp className="relative overflow-x-auto rounded-xl border border-default bg-panel">
          <table className="w-full min-w-[760px] border-collapse text-[13px]">
            <thead className="bg-subtle text-left text-[12px] text-secondary">
              <tr className="border-b border-default">
                <th className="h-9 px-3 pl-4 font-medium">Departemen</th>
                <th className="h-9 px-3 font-medium">Tempat dan tanggal</th>
                <th className="h-9 px-3 font-medium">Poin yang disampaikan</th>
                <th className="h-9 px-3 font-medium">Catatan evaluasi</th>
                <th className="h-9 w-10 px-3 pr-4">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] align-top">
              {data.map((e) => (
                <tr key={e.id}>
                  <td className="px-3 py-2.5 pl-4 font-medium text-primary">
                    {e.departemen}
                    <p className="mt-0.5 text-[12px] font-normal text-tertiary">oleh {e.pengisi}</p>
                  </td>
                  <td
                    className="px-3 py-2.5 whitespace-nowrap text-secondary"
                    data-label="Tempat dan tanggal"
                  >
                    <span>
                      {e.tempat}
                      <br />
                      {formatTanggalPendek(e.tanggal)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-pre-wrap text-primary" data-label="Poin">
                    <span>{e.poin}</span>
                  </td>
                  <td
                    className="px-3 py-2.5 whitespace-pre-wrap text-secondary"
                    data-label="Catatan"
                  >
                    <span>{e.catatan || '-'}</span>
                  </td>
                  <td className="px-3 py-2.5 pr-4 text-right" data-label="">
                    {e.bolehHapus ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Hapus evaluasi ${e.departemen} ${e.tanggal}`}
                        loading={hapus === e.id}
                        onClick={() => void hapusSatu(e.id)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FormEvaluasi
        departemen={departemen}
        buka={buka}
        onTutup={(tersimpan) => {
          setBuka(false);
          if (tersimpan) router.refresh();
        }}
      />
    </div>
  );
}
