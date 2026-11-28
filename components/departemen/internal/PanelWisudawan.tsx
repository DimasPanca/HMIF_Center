'use client';

import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { ClipboardPaste, ExternalLink, GraduationCap } from 'lucide-react';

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

import { panggil } from '../aksi';

type Status = 'BELUM' | 'SUDAH' | 'TIDAK_TERJANGKAU';

export interface WisudawanTampil {
  id: string;
  gelombang: string;
  nama: string;
  jenis_kelamin: string | null;
  angkatan: number | null;
  kontak: string;
  status: Status;
  catatan: string;
  dihubungi_oleh: string | null;
  terdata?: boolean;
}

const LABEL_STATUS: Record<Status, string> = {
  BELUM: 'Belum dihubungi',
  SUDAH: 'Sudah dihubungi',
  TIDAK_TERJANGKAU: 'Tidak terjangkau',
};

function FormTempel({ buka, onTutup }: { buka: boolean; onTutup: (pesan: string | null) => void }) {
  const id = useId();
  const [gelombang, setGelombang] = useState('');
  const [teks, setTeks] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    const h = await panggil<{ baru: number; dilewati: number }>(
      '/api/departemen/internal/wisudawan',
      'POST',
      { gelombang, teks },
    );
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    setTeks('');
    onTutup(
      `${h.data.baru} wisudawan ditambahkan${h.data.dilewati ? `, ${h.data.dilewati} sudah ada` : ''}.`,
    );
  }

  return (
    <Dialog open={buka} onOpenChange={(b) => !b && !proses && onTutup(null)}>
      <DialogContent className="max-w-2xl">
        <form
          onSubmit={kirim}
          className="grid gap-4"
          noValidate
          data-testid="form-tempel-wisudawan"
        >
          <DialogHeader>
            <DialogTitle>Tempel daftar wisudawan</DialogTitle>
            <DialogDescription>
              Situs wisuda tidak bisa dibaca otomatis. Buka situsnya, pilih gelombang dan prodi 3337
              Informatika, blok tabelnya, salin, lalu tempel di bawah.
            </DialogDescription>
          </DialogHeader>
          <a
            href="https://wisuda.untirta.ac.id/data-wisudawan.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-link hover:underline"
          >
            Buka wisuda.untirta.ac.id <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
          <div className="grid gap-1.5 sm:w-48">
            <Label htmlFor={`${id}-gelombang`}>Gelombang</Label>
            <Input
              id={`${id}-gelombang`}
              value={gelombang}
              onChange={(e) => setGelombang(e.target.value)}
              placeholder="2026-7"
              maxLength={7}
            />
            <p className="text-[12px] text-tertiary">
              Kode di situs, mis. 2026-7 untuk Gelombang VII 2026.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-teks`}>Tabel yang disalin</Label>
            <Textarea
              id={`${id}-teks`}
              rows={8}
              value={teks}
              onChange={(e) => setTeks(e.target.value)}
              placeholder={
                'No\tNama Lengkap\tJenis Kelamin\tAngkatan\n1\tNAMA WISUDAWAN\tPerempuan\t2022'
              }
              className="font-mono text-[12px]"
            />
          </div>
          {galat ? (
            <p role="alert" className="text-[13px] text-danger">
              {galat}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" disabled={proses} onClick={() => onTutup(null)}>
              Batal
            </Button>
            <Button type="submit" loading={proses}>
              Tambahkan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Baris({
  w,
  bolehTulis,
  onBerubah,
}: {
  w: WisudawanTampil;
  bolehTulis: boolean;
  onBerubah: () => void;
}) {
  const [kontak, setKontak] = useState(w.kontak);
  const [simpan, setSimpan] = useState(false);

  async function ubah(status: Status, kontakBaru = kontak) {
    setSimpan(true);
    const h = await panggil(`/api/departemen/internal/wisudawan/${w.id}`, 'PATCH', {
      status,
      kontak: kontakBaru,
      catatan: w.catatan,
    });
    setSimpan(false);
    if (h.ok) onBerubah();
  }

  return (
    <tr>
      <td className="px-3 py-2 pl-4">
        <p className="font-medium text-primary">{w.nama}</p>
        <p className="text-[12px] text-tertiary">
          {[
            w.angkatan ? `Angkatan ${w.angkatan}` : null,
            w.jenis_kelamin,
            w.terdata ? 'Terdata di Kaderisasi' : null,
          ]
            .filter(Boolean)
            .join(' · ') || '-'}
        </p>
      </td>
      <td className="px-3 py-2" data-label="Kontak">
        {bolehTulis ? (
          <Input
            aria-label={`Kontak ${w.nama}`}
            value={kontak}
            maxLength={200}
            onChange={(e) => setKontak(e.target.value)}
            onBlur={() => kontak !== w.kontak && void ubah(w.status)}
            placeholder="Nomor WA…"
            className="h-8 text-[13px]"
          />
        ) : (
          <span className="text-secondary">{w.kontak || '-'}</span>
        )}
      </td>
      <td className="px-3 py-2" data-label="Status">
        {bolehTulis ? (
          <Select
            aria-label={`Status ${w.nama}`}
            placeholder={null}
            value={w.status}
            disabled={simpan}
            onChange={(e) => void ubah(e.target.value as Status)}
            className="h-8 text-[13px]"
          >
            {(Object.keys(LABEL_STATUS) as Status[]).map((s) => (
              <option key={s} value={s}>
                {LABEL_STATUS[s]}
              </option>
            ))}
          </Select>
        ) : (
          <Badge
            variant="outline"
            tone={w.status === 'SUDAH' ? 'success' : w.status === 'BELUM' ? 'warning' : 'neutral'}
          >
            {LABEL_STATUS[w.status]}
          </Badge>
        )}
        {w.dihubungi_oleh ? (
          <p className="mt-1 text-[12px] text-tertiary">oleh {w.dihubungi_oleh}</p>
        ) : null}
      </td>
    </tr>
  );
}

export function PanelWisudawan({
  data,
  bolehTulis,
}: {
  data: readonly WisudawanTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const daftarGelombang = useMemo(() => [...new Set(data.map((w) => w.gelombang))], [data]);
  const [gelombang, setGelombang] = useState<string>(daftarGelombang[0] ?? '');
  const aktif = daftarGelombang.includes(gelombang) ? gelombang : (daftarGelombang[0] ?? '');
  const tampil = data.filter((w) => w.gelombang === aktif);
  const sudah = tampil.filter((w) => w.status === 'SUDAH').length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {daftarGelombang.length ? (
            <Select
              aria-label="Gelombang wisuda"
              placeholder={null}
              value={aktif}
              onChange={(e) => setGelombang(e.target.value)}
              className="h-8 w-44 text-[13px]"
            >
              {daftarGelombang.map((g) => (
                <option key={g} value={g}>
                  Gelombang {g}
                </option>
              ))}
            </Select>
          ) : null}
          {tampil.length ? (
            <p className="text-[13px] text-secondary">
              <span className="font-medium text-primary tabular-nums">
                {sudah}/{tampil.length}
              </span>{' '}
              sudah dihubungi
            </p>
          ) : null}
        </div>
        {bolehTulis ? (
          <Button size="sm" onClick={() => setBuka(true)} data-testid="wisudawan-tempel">
            <ClipboardPaste aria-hidden="true" />
            Tempel daftar
          </Button>
        ) : null}
      </div>
      {info ? (
        <p role="status" className="text-[13px] text-[var(--success)]">
          {info}
        </p>
      ) : null}

      {tampil.length === 0 ? (
        <Empty className="min-h-[240px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GraduationCap aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada daftar wisudawan</EmptyTitle>
            <EmptyDescription>
              {bolehTulis
                ? 'Tempel tabel wisudawan Informatika dari situs wisuda Untirta untuk mulai mencatat siapa yang sudah dihubungi.'
                : 'Departemen Internal belum menempelkan daftar gelombang ini.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div data-kartu-hp className="relative overflow-x-auto rounded-xl border border-default bg-panel">
          <table className="w-full min-w-[640px] border-collapse text-[13px]">
            <thead className="bg-subtle text-left text-[12px] text-secondary">
              <tr className="border-b border-default">
                <th className="h-9 px-3 pl-4 font-medium">Nama lengkap</th>
                <th className="h-9 w-56 px-3 font-medium">Kontak</th>
                <th className="h-9 w-52 px-3 pr-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {tampil.map((w) => (
                <Baris
                  key={`${w.id}-${w.status}-${w.kontak}`}
                  w={w}
                  bolehTulis={bolehTulis}
                  onBerubah={() => router.refresh()}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FormTempel
        buka={buka}
        onTutup={(pesan) => {
          setBuka(false);
          if (pesan) {
            setInfo(pesan);
            router.refresh();
          }
        }}
      />
    </div>
  );
}
