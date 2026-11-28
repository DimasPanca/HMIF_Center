'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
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

import { panggil } from '../aksi';

export interface PenyelenggaraTampil {
  id: string;
  nama: string;
  kata_kunci: string;
  bidang: string;
  situs: string | null;
  catatan: string;
}

function FormPenyelenggara({
  awal,
  onTutup,
}: {
  awal: PenyelenggaraTampil | 'baru' | null;
  onTutup: (ok: boolean) => void;
}) {
  const id = useId();
  const sunting = awal && awal !== 'baru' ? awal : null;
  const [n, setN] = useState(() => ({
    nama: sunting?.nama ?? '',
    kata_kunci: sunting?.kata_kunci ?? '',
    bidang: sunting?.bidang ?? '',
    situs: sunting?.situs ?? '',
    catatan: sunting?.catatan ?? '',
  }));
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const ubah = (k: keyof typeof n, v: string) => setN((x) => ({ ...x, [k]: v }));

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    const h = sunting
      ? await panggil(`/api/departemen/rnd/penyelenggara/${sunting.id}`, 'PUT', n)
      : await panggil('/api/departemen/rnd/penyelenggara', 'POST', n);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  return (
    <Dialog open={awal !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-lg">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-penyelenggara">
          <DialogHeader>
            <DialogTitle>
              {sunting ? `Sunting ${sunting.nama}` : 'Tambah penyelenggara'}
            </DialogTitle>
            <DialogDescription>
              Lomba yang nama atau penyelenggaranya memuat kata kunci ini ditandai tepercaya di
              daftar mentoring.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-nama`}>Nama</Label>
              <Input
                id={`${id}-nama`}
                value={n.nama}
                maxLength={120}
                onChange={(e) => ubah('nama', e.target.value)}
                placeholder="Mis. Gemastik"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-kunci`}>Kata kunci (pisahkan dengan koma)</Label>
              <Input
                id={`${id}-kunci`}
                value={n.kata_kunci}
                maxLength={200}
                onChange={(e) => ubah('kata_kunci', e.target.value)}
                placeholder="gemastik"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-bidang`}>Bidang lomba</Label>
              <Input
                id={`${id}-bidang`}
                value={n.bidang}
                maxLength={200}
                onChange={(e) => ubah('bidang', e.target.value)}
                placeholder="Competitive programming, data mining, CTF…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-situs`}>Situs resmi</Label>
              <Input
                id={`${id}-situs`}
                type="url"
                value={n.situs}
                maxLength={500}
                onChange={(e) => ubah('situs', e.target.value)}
                placeholder="https://…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-catatan`}>Catatan</Label>
              <Input
                id={`${id}-catatan`}
                value={n.catatan}
                maxLength={1000}
                onChange={(e) => ubah('catatan', e.target.value)}
                placeholder="Biasanya buka pendaftaran Mei; tim 3 orang…"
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

export function PanelPenyelenggara({
  data,
  bolehTulis,
}: {
  data: readonly PenyelenggaraTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<PenyelenggaraTampil | 'baru' | null>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);

  async function hapus(p: PenyelenggaraTampil) {
    setSibuk(p.id);
    const h = await panggil(`/api/departemen/rnd/penyelenggara/${p.id}`, 'DELETE');
    setSibuk(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[13px] leading-5 text-secondary">
          Daftar ini dipakai menandai lomba bergengsi di tab Mentoring. Situs resmi diisi dari
          halaman penyelenggara terbaru.
        </p>
        {bolehTulis ? (
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => setForm('baru')}
            data-testid="penyelenggara-tambah"
          >
            <Plus aria-hidden="true" />
            Tambah
          </Button>
        ) : null}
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
          className="w-full min-w-[720px] border-collapse text-[13px]"
          data-testid="tabel-penyelenggara"
        >
          <thead className="bg-subtle text-left text-[12px] text-secondary">
            <tr className="border-b border-default">
              <th className="h-9 px-3 pl-4 font-medium">Penyelenggara</th>
              <th className="h-9 px-3 font-medium">Bidang</th>
              <th className="h-9 px-3 font-medium">Kata kunci</th>
              <th className="h-9 px-3 font-medium">Situs</th>
              {bolehTulis ? (
                <th className="h-9 px-3 pr-4">
                  <span className="sr-only">Aksi</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)] align-top">
            {data.map((p) => (
              <tr key={p.id}>
                <td className="px-3 py-2.5 pl-4">
                  <p className="font-medium text-primary">{p.nama}</p>
                  {p.catatan ? <p className="text-[12px] text-tertiary">{p.catatan}</p> : null}
                </td>
                <td className="max-w-[20rem] px-3 py-2.5 text-secondary" data-label="Bidang">
                  <span>{p.bidang || '-'}</span>
                </td>
                <td
                  className="px-3 py-2.5 font-mono text-[12px] text-secondary"
                  data-label="Kata kunci"
                >
                  <span>{p.kata_kunci || '-'}</span>
                </td>
                <td className="px-3 py-2.5" data-label="Situs">
                  {p.situs ? (
                    <a
                      href={p.situs}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-link hover:underline"
                    >
                      Buka
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="text-tertiary">Belum diisi</span>
                  )}
                </td>
                {bolehTulis ? (
                  <td className="px-3 py-2.5 pr-4" data-label="">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Sunting ${p.nama}`}
                        onClick={() => setForm(p)}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Hapus ${p.nama}`}
                        loading={sibuk === p.id}
                        onClick={() => void hapus(p)}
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
      </div>
      <FormPenyelenggara
        key={form && form !== 'baru' ? form.id : form ? 'baru' : 'tutup'}
        awal={form}
        onTutup={(ok) => {
          setForm(null);
          if (ok) router.refresh();
        }}
      />
    </div>
  );
}
