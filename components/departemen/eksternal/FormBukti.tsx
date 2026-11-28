'use client';

import { useId, useState, type FormEvent } from 'react';
import { ScanSearch } from 'lucide-react';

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

export interface TargetBukti {
  mitraId: string;
  nama: string;
  jenis: 'COMVIS' | 'SPONSOR';
}

/**
 * Tambah bukti kampus. Server membuka tautannya dan mencari nama perusahaan serta nama kampus;
 * bila keduanya tidak tertulis, bukti ditolak dan tidak tersimpan.
 */
export function FormBukti({
  target,
  onTutup,
}: {
  target: TargetBukti | null;
  onTutup: (pesan: string | null) => void;
}) {
  const id = useId();
  const [kampus, setKampus] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [tautan, setTautan] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function kirim(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setProses(true);
    setGalat(null);
    const h = await panggil<{ status: string }>(
      `/api/departemen/eksternal/mitra/${target.mitraId}/bukti`,
      'POST',
      {
        jenis: target.jenis,
        kampus,
        keterangan,
        tautan,
      },
    );
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    setKampus('');
    setKeterangan('');
    setTautan('');
    onTutup(
      h.data.status === 'LULUS'
        ? `Bukti diterima: nama ${target.nama} dan ${kampus} ditemukan di halaman sumber.`
        : `Bukti tersimpan, tetapi halaman sumber tidak bisa dibuka otomatis. Buka tautannya lalu tekan "Sudah saya cek".`,
    );
  }

  const sponsor = target?.jenis === 'SPONSOR';
  return (
    <Dialog open={target !== null} onOpenChange={(b) => !b && !proses && onTutup(null)}>
      <DialogContent className="max-w-xl">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-bukti">
          <DialogHeader>
            <DialogTitle>
              {sponsor ? 'Bukti kampus yang disponsori' : 'Bukti kampus yang pernah company visit'}
            </DialogTitle>
            <DialogDescription>
              Tempel tautan berita, unggahan, atau rilis resmi yang menyebut{' '}
              <strong>{target?.nama}</strong> dan kampus itu. Server akan membuka tautannya dan
              memastikan kedua nama tertulis di sana.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-kampus`}>Nama kampus</Label>
              <Input
                id={`${id}-kampus`}
                value={kampus}
                maxLength={200}
                onChange={(e) => setKampus(e.target.value)}
                placeholder="Mis. BINUS University…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-ket`}>Keterangan</Label>
              <Input
                id={`${id}-ket`}
                value={keterangan}
                maxLength={500}
                onChange={(e) => setKeterangan(e.target.value)}
                placeholder="Mis. School of Computer Science, 6 Agu 2024…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tautan`}>Tautan bukti</Label>
              <Input
                id={`${id}-tautan`}
                type="url"
                value={tautan}
                maxLength={1000}
                onChange={(e) => setTautan(e.target.value)}
                placeholder="https://…"
              />
            </div>
          </div>
          {galat ? (
            <p
              role="alert"
              className="rounded-md bg-[var(--danger-subtle)] p-3 text-[13px] leading-5 text-primary"
            >
              {galat}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={proses} onClick={() => onTutup(null)}>
              Batal
            </Button>
            <Button type="submit" loading={proses}>
              <ScanSearch aria-hidden="true" />
              Cek dan simpan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
