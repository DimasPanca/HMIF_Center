'use client';

import { useRouter } from 'next/navigation';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Download, FileText, ImageIcon, Pencil, Search, Trash2, Trophy, Upload } from 'lucide-react';

import { TautanBagikan } from '@/components/shared/TautanBagikan';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { LABEL_TINGKAT, TINGKAT_PRESTASI, type TingkatPrestasi } from '@/lib/departemen/prestasi/murni';

import { panggil } from '../aksi';
import type { PrestasiTampil } from './tipe';

const KOLOM_SUNTING = [
  ['nama', 'Nama lengkap'],
  ['nim', 'NIM'],
  ['jurusan', 'Jurusan'],
  ['peringkat', 'Peringkat'],
  ['nama_prestasi', 'Nama prestasi'],
  ['nama_kegiatan', 'Nama kegiatan'],
  ['penyelenggara', 'Penyelenggara'],
  ['tema', 'Tema'],
  ['pembimbing', 'Dosen pembimbing/pendamping'],
  ['url_penyelenggara', 'Laman penyelenggara'],
  ['kontak', 'No. telepon/WA'],
] as const;

function DialogSunting({ awal, onTutup }: { awal: PrestasiTampil; onTutup: (ok: boolean) => void }) {
  const id = useId();
  const [n, setN] = useState({ ...awal, url_penyelenggara: awal.url_penyelenggara ?? '' });
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  async function simpan(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    const h = await panggil(`/api/departemen/prestasi/${awal.id}`, 'PUT', n);
    setProses(false);
    if (!h.ok) return setGalat(h.pesan);
    onTutup(true);
  }
  return (
    <Dialog open onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={simpan} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Sunting data prestasi</DialogTitle>
            <DialogDescription>Foto dan sertifikat tidak berubah.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {KOLOM_SUNTING.map(([k, label]) => (
              <div key={k} className="grid gap-1.5">
                <Label htmlFor={`${id}-${k}`}>{label}</Label>
                <Input id={`${id}-${k}`} value={n[k] ?? ''} onChange={(e) => setN((x) => ({ ...x, [k]: e.target.value }))} />
              </div>
            ))}
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tingkat`}>Tingkat</Label>
              <Select
                id={`${id}-tingkat`}
                placeholder={null}
                value={n.tingkat}
                onChange={(e) => setN((x) => ({ ...x, tingkat: e.target.value as TingkatPrestasi }))}
              >
                {TINGKAT_PRESTASI.map((t) => (
                  <option key={t} value={t}>
                    {LABEL_TINGKAT[t]}
                  </option>
                ))}
              </Select>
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

/**
 * "List data mahasiswa berprestasi HMIF FT Untirta" (ADR-077): data dari form prestasi, bisa diimpor
 * dari dan diekspor ke Excel dengan kolom yang sama seperti form.
 */
export function PanelBerprestasi({ data, bolehTulis }: { data: readonly PrestasiTampil[]; bolehTulis: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [cari, setCari] = useState('');
  const [tingkat, setTingkat] = useState<TingkatPrestasi | ''>('');
  const [sunting, setSunting] = useState<PrestasiTampil | null>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return data.filter(
      (p) =>
        (!tingkat || p.tingkat === tingkat) &&
        (!q || [p.nama, p.nim, p.nama_prestasi, p.nama_kegiatan].some((s) => s.toLowerCase().includes(q))),
    );
  }, [data, cari, tingkat]);

  async function impor(f: File | undefined) {
    if (input.current) input.current.value = '';
    if (!f) return;
    setSibuk('impor');
    setPesan(null);
    try {
      const form = new FormData();
      form.set('berkas', f);
      const r = await fetch('/api/departemen/prestasi/impor', { method: 'POST', body: form });
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean;
        data?: { masuk: number; sudahAda: number; dilewati: { baris: number; alasan: string }[] };
        error?: { message?: string };
      } | null;
      if (!r.ok || !j?.ok || !j.data) {
        setPesan({ ok: false, teks: j?.error?.message ?? 'Impor gagal.' });
        return;
      }
      const d = j.data;
      setPesan({
        ok: true,
        teks: `${d.masuk} data baru diimpor${d.sudahAda ? `, ${d.sudahAda} sudah ada` : ''}${
          d.dilewati.length ? `, ${d.dilewati.length} baris dilewati (mis. baris ${d.dilewati[0]!.baris}: ${d.dilewati[0]!.alasan})` : ''
        }.`,
      });
      router.refresh();
    } catch {
      setPesan({ ok: false, teks: 'Tidak dapat terhubung ke server.' });
    } finally {
      setSibuk(null);
    }
  }

  async function hapus(p: PrestasiTampil) {
    setSibuk(p.id);
    const h = await panggil(`/api/departemen/prestasi/${p.id}`, 'DELETE');
    setSibuk(null);
    setPesan(h.ok ? null : { ok: false, teks: h.pesan });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <TautanBagikan
        judul="Form pendataan prestasi"
        jalur="/prestasi"
        keterangan="Isian form ini masuk ke daftar ini dan ke Kominfo untuk konten apresiasi."
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-tertiary" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Cari nama, NIM, atau prestasi"
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari nama, NIM, prestasi…"
            className="h-8 pl-8 text-[13px]"
          />
        </div>
        <Select
          aria-label="Saring tingkat"
          placeholder={null}
          value={tingkat}
          onChange={(e) => setTingkat(e.target.value as TingkatPrestasi | '')}
          className="h-8 w-full text-[13px] sm:w-44"
        >
          <option value="">Semua tingkat</option>
          {TINGKAT_PRESTASI.map((t) => (
            <option key={t} value={t}>
              {LABEL_TINGKAT[t]}
            </option>
          ))}
        </Select>
        <div className="flex gap-2 sm:ml-auto">
          <Button asChild variant="outline" size="sm">
            <a href="/api/departemen/prestasi/ekspor" download data-testid="prestasi-ekspor">
              <Download aria-hidden="true" />
              Ekspor Excel
            </a>
          </Button>
          {bolehTulis ? (
            <Button size="sm" loading={sibuk === 'impor'} onClick={() => input.current?.click()} data-testid="prestasi-impor">
              <Upload aria-hidden="true" />
              Impor Excel
            </Button>
          ) : null}
          <input
            ref={input}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label="Pilih berkas Excel"
            onChange={(e) => void impor(e.target.files?.[0])}
          />
        </div>
      </div>
      {bolehTulis ? (
        <p className="text-[12px] text-tertiary">
          Impor memakai kolom yang sama seperti hasil ekspor: Nama, NIM, Jurusan, Tingkat Prestasi, Nama Prestasi, Nama
          Kegiatan, Penyelenggara, Peringkat, Dosen Pembimbing, URL Penyelenggara, Tema, No Tlp/WA.
        </p>
      ) : null}
      {pesan ? (
        <p role={pesan.ok ? 'status' : 'alert'} className={pesan.ok ? 'text-[13px] text-success' : 'text-[13px] text-danger'}>
          {pesan.teks}
        </p>
      ) : null}

      {tampil.length === 0 ? (
        <Empty className="min-h-[220px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Trophy aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{data.length ? 'Tidak ada yang cocok' : 'Belum ada data mahasiswa berprestasi'}</EmptyTitle>
            <EmptyDescription>
              {data.length ? 'Ganti kata kunci atau tingkat.' : 'Bagikan tautan form di atas atau impor dari Excel.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div data-kartu-hp className="relative overflow-x-auto rounded-xl border border-default bg-panel">
          <table className="w-full min-w-[960px] border-collapse text-[13px]" data-testid="tabel-berprestasi">
            <thead className="bg-subtle text-left text-[12px] text-secondary">
              <tr className="border-b border-default">
                <th className="h-9 w-10 px-3 pl-4 font-medium">No</th>
                <th className="h-9 px-3 font-medium">Mahasiswa</th>
                <th className="h-9 px-3 font-medium">Prestasi</th>
                <th className="h-9 px-3 font-medium">Tingkat</th>
                <th className="h-9 px-3 font-medium">Pembimbing</th>
                <th className="h-9 px-3 font-medium">Berkas</th>
                <th className="h-9 px-3 pr-4">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] align-top">
              {tampil.map((p, i) => (
                <tr key={p.id}>
                  <td className="px-3 py-2.5 pl-4 text-tertiary tabular-nums">{i + 1}</td>
                  <td className="px-3 py-2.5" data-label="Mahasiswa">
                    <span className="grid">
                      <span className="font-medium text-primary">{p.nama}</span>
                      <span className="text-[12px] text-tertiary tabular-nums">
                        {p.nim} · {p.jurusan}
                      </span>
                    </span>
                  </td>
                  <td className="max-w-[24rem] px-3 py-2.5" data-label="Prestasi">
                    <span className="grid">
                      <span className="text-primary">
                        {p.nama_prestasi}
                        {p.peringkat ? <span className="text-tertiary"> · {p.peringkat}</span> : null}
                      </span>
                      <span className="text-[12px] text-tertiary">
                        {p.nama_kegiatan}
                        {p.penyelenggara ? ` · ${p.penyelenggara}` : ''}
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5" data-label="Tingkat">
                    <Badge variant="outline">{LABEL_TINGKAT[p.tingkat]}</Badge>
                  </td>
                  <td className="px-3 py-2.5 text-secondary" data-label="Pembimbing">
                    <span>{p.pembimbing || '-'}</span>
                  </td>
                  <td className="px-3 py-2.5" data-label="Berkas">
                    <span className="flex gap-2">
                      {p.ada_foto ? (
                        <a href={`/api/departemen/prestasi/${p.id}/berkas?jenis=foto`} target="_blank" rel="noopener noreferrer" title="Foto penyerahan" className="text-link">
                          <ImageIcon className="size-4" aria-label="Foto penyerahan" />
                        </a>
                      ) : null}
                      {p.ada_sertifikat ? (
                        <a href={`/api/departemen/prestasi/${p.id}/berkas?jenis=sertifikat`} target="_blank" rel="noopener noreferrer" title="Sertifikat" className="text-link">
                          <FileText className="size-4" aria-label="Sertifikat" />
                        </a>
                      ) : null}
                      {!p.ada_foto && !p.ada_sertifikat ? <span className="text-tertiary">-</span> : null}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 pr-4" data-label="">
                    {bolehTulis ? (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon-sm" aria-label={`Sunting ${p.nama_prestasi}`} onClick={() => setSunting(p)}>
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Hapus ${p.nama_prestasi}`}
                          loading={sibuk === p.id}
                          onClick={() => void hapus(p)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sunting ? (
        <DialogSunting
          awal={sunting}
          onTutup={(ok) => {
            setSunting(null);
            if (ok) router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
