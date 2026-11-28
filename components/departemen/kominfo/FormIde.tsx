'use client';

import { useId, useState, type FormEvent } from 'react';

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
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

import { panggil } from '../aksi';

export type FormatKonten = 'FEED' | 'CAROUSEL' | 'REELS' | 'STORY' | 'ARTIKEL';
export type StatusKonten = 'IDE' | 'DIJADWALKAN' | 'TERBIT' | 'BATAL';

export interface IdeTampil {
  id: string;
  judul: string;
  catatan: string;
  sumber_tautan: string | null;
  sumber: string;
  format: FormatKonten;
  status: StatusKonten;
  tanggal_rencana: string | null;
  tautan_terbit: string | null;
  pembuat: string | null;
}

export const LABEL_FORMAT: Record<FormatKonten, string> = {
  FEED: 'Feed',
  CAROUSEL: 'Carousel',
  REELS: 'Reels',
  STORY: 'Story',
  ARTIKEL: 'Artikel',
};

export const LABEL_STATUS_KONTEN: Record<StatusKonten, string> = {
  IDE: 'Ide',
  DIJADWALKAN: 'Dijadwalkan',
  TERBIT: 'Terbit',
  BATAL: 'Batal',
};

export type AwalIde = IdeTampil | Partial<Omit<IdeTampil, 'id'>> | null;

export function FormIde({ awal, onTutup }: { awal: AwalIde; onTutup: (ok: boolean) => void }) {
  const id = useId();
  const sunting = awal && 'id' in awal ? awal : null;
  const [n, setN] = useState(() => ({
    judul: awal?.judul ?? '',
    catatan: awal?.catatan ?? '',
    sumber_tautan: awal?.sumber_tautan ?? '',
    sumber: awal?.sumber ?? '',
    format: (awal?.format ?? 'FEED') as FormatKonten,
    status: (awal?.status ?? 'IDE') as StatusKonten,
    tanggal_rencana: awal?.tanggal_rencana ?? '',
    tautan_terbit: awal?.tautan_terbit ?? '',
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
      ? await panggil(`/api/departemen/kominfo/konten/${sunting.id}`, 'PUT', n)
      : await panggil('/api/departemen/kominfo/konten', 'POST', n);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  return (
    <Dialog open={awal !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-ide">
          <DialogHeader>
            <DialogTitle>{sunting ? 'Sunting ide konten' : 'Ide konten baru'}</DialogTitle>
            <DialogDescription>
              Jadwalkan dengan tanggal tayang; ide terjadwal muncul di Kalender bersama hari
              penting.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-judul`}>Judul</Label>
              <Input
                id={`${id}-judul`}
                value={n.judul}
                maxLength={300}
                onChange={(e) => ubah('judul', e.target.value)}
                placeholder="Mis. 5 tanda akunmu ikut bocor dan cara mengeceknya…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-format`}>Format</Label>
              <Select
                id={`${id}-format`}
                placeholder={null}
                value={n.format}
                onChange={(e) => ubah('format', e.target.value as FormatKonten)}
              >
                {(Object.keys(LABEL_FORMAT) as FormatKonten[]).map((f) => (
                  <option key={f} value={f}>
                    {LABEL_FORMAT[f]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-status`}>Status</Label>
              <Select
                id={`${id}-status`}
                placeholder={null}
                value={n.status}
                onChange={(e) => ubah('status', e.target.value as StatusKonten)}
              >
                {(Object.keys(LABEL_STATUS_KONTEN) as StatusKonten[]).map((s) => (
                  <option key={s} value={s}>
                    {LABEL_STATUS_KONTEN[s]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tanggal`}>
                Tanggal tayang{' '}
                {n.status === 'DIJADWALKAN' ? null : (
                  <span className="font-normal text-tertiary">(opsional)</span>
                )}
              </Label>
              <Input
                id={`${id}-tanggal`}
                type="date"
                value={n.tanggal_rencana}
                onChange={(e) => ubah('tanggal_rencana', e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-terbit`}>
                Tautan postingan <span className="font-normal text-tertiary">(setelah terbit)</span>
              </Label>
              <Input
                id={`${id}-terbit`}
                type="url"
                value={n.tautan_terbit}
                maxLength={1000}
                onChange={(e) => ubah('tautan_terbit', e.target.value)}
                placeholder="https://instagram.com/p/…"
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-catatan`}>Catatan</Label>
              <Textarea
                id={`${id}-catatan`}
                rows={3}
                value={n.catatan}
                maxLength={3000}
                onChange={(e) => ubah('catatan', e.target.value)}
                placeholder="Sudut pandang, poin slide, pembagian tugas desain…"
              />
            </div>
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
