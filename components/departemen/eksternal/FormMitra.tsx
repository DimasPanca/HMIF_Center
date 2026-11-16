'use client';

import { useId, useState, type FormEvent } from 'react';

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
import { Textarea } from '@/components/ui/textarea';

import { panggil } from '../aksi';
import type { MitraTampil } from './tipe';

const KOSONG = {
  nama: '',
  lokasi: '',
  bidang: '',
  situs: '',
  narahubung: '',
  catatan: '',
  status: 'REKOMENDASI' as 'DIKUNJUNGI' | 'REKOMENDASI',
  tanggal_kunjungan: '',
  untuk_comvis: true,
  untuk_sponsor: false,
};

export type AwalMitra = MitraTampil | Partial<typeof KOSONG> | null;

export function FormMitra({
  awal,
  onTutup,
}: {
  awal: AwalMitra;
  onTutup: (tersimpan: boolean) => void;
}) {
  const id = useId();
  const sunting = awal && 'id' in awal ? awal : null;
  const [n, setN] = useState(() => ({
    ...KOSONG,
    ...(awal ?? {}),
    situs: (awal && 'situs' in awal ? awal.situs : '') ?? '',
    tanggal_kunjungan: (awal && 'tanggal_kunjungan' in awal ? awal.tanggal_kunjungan : '') ?? '',
  }));
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const ubah = <K extends keyof typeof KOSONG>(k: K, v: (typeof KOSONG)[K]) =>
    setN((x) => ({ ...x, [k]: v }));

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    const badan = {
      nama: n.nama,
      lokasi: n.lokasi,
      bidang: n.bidang,
      situs: n.situs,
      narahubung: n.narahubung,
      catatan: n.catatan,
      status: n.status,
      tanggal_kunjungan: n.status === 'DIKUNJUNGI' ? n.tanggal_kunjungan : '',
      untuk_comvis: n.untuk_comvis,
      untuk_sponsor: n.untuk_sponsor,
    };
    const h = sunting
      ? await panggil(`/api/departemen/eksternal/mitra/${sunting.id}`, 'PUT', badan)
      : await panggil('/api/departemen/eksternal/mitra', 'POST', badan);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }

  return (
    <Dialog open={awal !== null} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-mitra">
          <DialogHeader>
            <DialogTitle>{sunting ? `Sunting ${sunting.nama}` : 'Tambah perusahaan'}</DialogTitle>
            <DialogDescription>
              Narahubung cukup kontak resmi perusahaan (email atau telepon korporat), bukan kontak
              pribadi.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-nama`}>Nama perusahaan</Label>
              <Input
                id={`${id}-nama`}
                value={n.nama}
                maxLength={200}
                onChange={(e) => ubah('nama', e.target.value)}
                placeholder="Mis. Telkomsigma…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-lokasi`}>Lokasi</Label>
              <Input
                id={`${id}-lokasi`}
                value={n.lokasi}
                maxLength={200}
                onChange={(e) => ubah('lokasi', e.target.value)}
                placeholder="Serpong, Tangerang Selatan…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-bidang`}>Bidang</Label>
              <Input
                id={`${id}-bidang`}
                value={n.bidang}
                maxLength={200}
                onChange={(e) => ubah('bidang', e.target.value)}
                placeholder="Data center, cloud…"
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
              <Label htmlFor={`${id}-status`}>Status</Label>
              <Select
                id={`${id}-status`}
                placeholder={null}
                value={n.status}
                onChange={(e) => ubah('status', e.target.value as typeof n.status)}
              >
                <option value="REKOMENDASI">Rekomendasi</option>
                <option value="DIKUNJUNGI">Sudah dikunjungi HMIF</option>
              </Select>
            </div>
            {n.status === 'DIKUNJUNGI' ? (
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-tgl`}>Tanggal kunjungan</Label>
                <Input
                  id={`${id}-tgl`}
                  type="date"
                  value={n.tanggal_kunjungan}
                  onChange={(e) => ubah('tanggal_kunjungan', e.target.value)}
                />
              </div>
            ) : null}
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-narahubung`}>Narahubung resmi</Label>
              <Textarea
                id={`${id}-narahubung`}
                rows={2}
                value={n.narahubung}
                maxLength={500}
                onChange={(e) => ubah('narahubung', e.target.value)}
                placeholder="corp.com@perusahaan.co.id (Corporate Communication) · +62 21 …"
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-catatan`}>Catatan</Label>
              <Textarea
                id={`${id}-catatan`}
                rows={2}
                value={n.catatan}
                maxLength={2000}
                onChange={(e) => ubah('catatan', e.target.value)}
                placeholder="Paling dekat dari Serang; materi data center dan keamanan siber…"
              />
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 sm:col-span-2">
              <label className="flex items-center gap-2 text-[14px]">
                <Checkbox
                  checked={n.untuk_comvis}
                  onChange={(e) => ubah('untuk_comvis', e.currentTarget.checked)}
                />
                Tujuan company visit
              </label>
              <label className="flex items-center gap-2 text-[14px]">
                <Checkbox
                  checked={n.untuk_sponsor}
                  onChange={(e) => ubah('untuk_sponsor', e.currentTarget.checked)}
                />
                Calon sponsor
              </label>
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
