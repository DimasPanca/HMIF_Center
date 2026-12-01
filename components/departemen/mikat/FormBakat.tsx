'use client';

import { useId, useState, type FormEvent } from 'react';
import { CheckCircle2, Plus, ShieldCheck, Trash2, User, Users } from 'lucide-react';

import { UnggahBerkas } from '@/components/shared/UnggahBerkas';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  BIDANG_BAKAT,
  CONTOH_CABANG,
  daftarAngkatan,
  LABEL_BIDANG,
  type BidangBakat,
} from '@/lib/departemen/mikat/bidang';
import { cn } from '@/lib/utils';

interface Anggota {
  nama: string;
  nim: string;
}

const AWAL = {
  nama: '',
  nim: '',
  bidang: '' as BidangBakat | '',
  cabang: '',
  bentuk: 'INDIVIDU' as 'INDIVIDU' | 'TIM',
  nama_tim: '',
  prestasi: '',
  portofolio: '',
  kontak: '',
};

export function FormBakat({ angkatanAwal }: { angkatanAwal: number | null }) {
  const id = useId();
  const [n, setN] = useState(AWAL);
  const [angkatan, setAngkatan] = useState(angkatanAwal ? String(angkatanAwal) : '');
  const [anggota, setAnggota] = useState<Anggota[]>([{ nama: '', nim: '' }]);
  const [situs, setSitus] = useState('');
  const [sertifikat, setSertifikat] = useState<File | null>(null);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [terkirim, setTerkirim] = useState(false);
  const ubah = <K extends keyof typeof AWAL>(k: K, v: (typeof AWAL)[K]) => {
    setN((x) => ({ ...x, [k]: v }));
    setGalat(null);
  };
  const ubahAnggota = (i: number, k: keyof Anggota, v: string) => {
    setAnggota((a) => a.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
    setGalat(null);
  };

  async function kirim(e: FormEvent) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    try {
      const form = new FormData();
      form.set(
        'data',
        JSON.stringify({
          ...n,
          angkatan,
          anggota: n.bentuk === 'TIM' ? anggota.filter((a) => a.nama.trim() || a.nim.trim()) : [],
          situs,
        }),
      );
      if (sertifikat) form.set('sertifikat', sertifikat);
      const r = await fetch('/api/bakat', { method: 'POST', body: form });
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (!r.ok || !j?.ok) {
        setGalat(j?.error?.message ?? 'Isian belum terkirim. Coba lagi.');
        return;
      }
      setTerkirim(true);
    } catch {
      setGalat('Tidak dapat terhubung. Periksa koneksi lalu coba lagi.');
    } finally {
      setProses(false);
    }
  }

  if (terkirim) {
    return (
      <div
        role="status"
        data-testid="bakat-terkirim"
        className="rounded-xl border border-default bg-panel p-6 text-center"
      >
        <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[var(--success-subtle)] text-[var(--success)]">
          <CheckCircle2 className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-3 text-[20px] leading-7 font-semibold">Terima kasih, bakatmu tercatat</h1>
        <p className="mx-auto mt-2 max-w-md text-[14px] leading-6 text-secondary">
          Departemen Minat dan Bakat akan menghubungi untuk lomba, latihan, atau tim yang cocok.
          Punya bakat lain? Kirim lagi dengan bidang yang berbeda.
        </p>
        <Button
          variant="outline"
          className="mt-5"
          onClick={() => {
            setN((x) => ({ ...AWAL, nama: x.nama, nim: x.nim, kontak: x.kontak }));
            setAnggota([{ nama: '', nim: '' }]);
            setSertifikat(null);
            setTerkirim(false);
          }}
        >
          Tambah bakat lain
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={kirim}
      noValidate
      className="rounded-xl border border-default bg-panel p-5 sm:p-6"
      data-testid="form-bakat"
    >
      <h1 className="text-[22px] leading-8 font-semibold">Pendataan Minat dan Bakat</h1>
      <p className="mt-1 text-[14px] leading-6 text-secondary">
        Untuk pengurus dan mahasiswa Informatika FT Untirta. Satu isian untuk satu bakat; punya
        beberapa bakat? Kirim lagi setelah selesai.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-nama`}>Nama lengkap</Label>
          <Input
            id={`${id}-nama`}
            autoComplete="name"
            value={n.nama}
            maxLength={200}
            onChange={(e) => ubah('nama', e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-nim`}>NIM</Label>
          <Input
            id={`${id}-nim`}
            inputMode="numeric"
            value={n.nim}
            maxLength={12}
            onChange={(e) => ubah('nim', e.target.value.replace(/\D/g, ''))}
            placeholder="3337…"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-angkatan`}>Angkatan</Label>
          <Select
            id={`${id}-angkatan`}
            placeholder="Pilih angkatan"
            value={angkatan}
            onChange={(e) => setAngkatan(e.target.value)}
          >
            {daftarAngkatan().map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-bidang`}>Bidang</Label>
          <Select
            id={`${id}-bidang`}
            placeholder="Pilih bidang"
            value={n.bidang}
            onChange={(e) => ubah('bidang', e.target.value as BidangBakat)}
          >
            {BIDANG_BAKAT.map((b) => (
              <option key={b} value={b}>
                {LABEL_BIDANG[b]}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-cabang`}>Cabang</Label>
          <Input
            id={`${id}-cabang`}
            value={n.cabang}
            maxLength={100}
            onChange={(e) => ubah('cabang', e.target.value)}
            placeholder={n.bidang ? CONTOH_CABANG[n.bidang] : 'Pilih bidang dulu…'}
          />
        </div>

        <fieldset className="grid gap-1.5 sm:col-span-2">
          <legend className="mb-1.5 text-[14px] font-medium text-primary">Bentuk</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['INDIVIDU', 'Individu', User],
                ['TIM', 'Tim', Users],
              ] as const
            ).map(([nilai, label, Ikon]) => (
              <label
                key={nilai}
                className={cn(
                  'flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[14px] transition-colors duration-fast motion-reduce:transition-none',
                  n.bentuk === nilai
                    ? 'border-[var(--primary)] bg-[var(--primary-subtle)] font-medium text-primary'
                    : 'border-default text-secondary hover:bg-subtle',
                )}
              >
                <input
                  type="radio"
                  name={`${id}-bentuk`}
                  value={nilai}
                  checked={n.bentuk === nilai}
                  onChange={() => ubah('bentuk', nilai)}
                  className="sr-only"
                />
                <Ikon className="size-4" aria-hidden="true" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        {n.bentuk === 'TIM' ? (
          <div className="grid gap-3 rounded-lg border border-default bg-subtle p-3 sm:col-span-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tim`}>
                Nama tim <span className="font-normal text-tertiary">(opsional)</span>
              </Label>
              <Input
                id={`${id}-tim`}
                value={n.nama_tim}
                maxLength={100}
                onChange={(e) => ubah('nama_tim', e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <p className="text-[13px] font-medium text-primary">Anggota tim selain kamu</p>
              {anggota.map((a, i) => (
                <div key={i} className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)_auto] gap-2">
                  <Input
                    aria-label={`Nama anggota ${i + 1}`}
                    value={a.nama}
                    maxLength={200}
                    onChange={(e) => ubahAnggota(i, 'nama', e.target.value)}
                    placeholder="Nama"
                  />
                  <Input
                    aria-label={`NIM anggota ${i + 1}`}
                    inputMode="numeric"
                    value={a.nim}
                    maxLength={12}
                    onChange={(e) => ubahAnggota(i, 'nim', e.target.value.replace(/\D/g, ''))}
                    placeholder="NIM"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus anggota ${i + 1}`}
                    disabled={anggota.length === 1}
                    onClick={() => setAnggota((x) => x.filter((_, j) => j !== i))}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={anggota.length >= 15}
                onClick={() => setAnggota((x) => [...x, { nama: '', nim: '' }])}
              >
                <Plus aria-hidden="true" />
                Tambah anggota
              </Button>
            </div>
          </div>
        ) : null}

        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-prestasi`}>
            Prestasi atau pengalaman <span className="font-normal text-tertiary">(opsional)</span>
          </Label>
          <Textarea
            id={`${id}-prestasi`}
            rows={3}
            value={n.prestasi}
            maxLength={2000}
            onChange={(e) => ubah('prestasi', e.target.value)}
            placeholder="Mis. Juara 2 Futsal Antar-Prodi FT 2025; pemain inti tim fakultas…"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-portofolio`}>
            Tautan portofolio <span className="font-normal text-tertiary">(opsional)</span>
          </Label>
          <Input
            id={`${id}-portofolio`}
            type="url"
            value={n.portofolio}
            maxLength={500}
            onChange={(e) => ubah('portofolio', e.target.value)}
            placeholder="https://instagram.com/…"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-kontak`}>
            Kontak <span className="font-normal text-tertiary">(opsional)</span>
          </Label>
          <Input
            id={`${id}-kontak`}
            value={n.kontak}
            maxLength={100}
            onChange={(e) => ubah('kontak', e.target.value)}
            placeholder="Nomor WhatsApp atau ID Line…"
          />
        </div>
        <div className="sm:col-span-2">
          <UnggahBerkas
            label="Sertifikat"
            keterangan="Sertifikat lomba atau pelatihan yang relevan. JPG, PNG, atau PDF (maksimal 1 MB); foto dikecilkan otomatis."
            berkas={sertifikat}
            onUbah={setSertifikat}
            testId="bakat-sertifikat"
          />
        </div>
        {/* Perangkap bot: tersembunyi dari manusia dan pembaca layar. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor={`${id}-situs`}>Situs</label>
          <input
            id={`${id}-situs`}
            tabIndex={-1}
            autoComplete="off"
            value={situs}
            onChange={(e) => setSitus(e.target.value)}
          />
        </div>
      </div>

      {galat ? (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {galat}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-subtle pt-4">
        <p className="flex items-center gap-1.5 text-[12px] leading-4 text-secondary">
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
          Hanya dibaca pengurus Minat dan Bakat, Ketua, dan Wakil.
        </p>
        <Button type="submit" loading={proses} data-testid="bakat-kirim">
          Kirim
        </Button>
      </div>
    </form>
  );
}
