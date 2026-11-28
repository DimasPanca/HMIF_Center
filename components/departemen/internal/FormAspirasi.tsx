'use client';

import { useId, useState, type FormEvent } from 'react';
import { CheckCircle2, LockKeyhole } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

const KATEGORI = [
  ['AKADEMIK', 'Akademik dan perkuliahan'],
  ['FASILITAS', 'Fasilitas kampus'],
  ['ORGANISASI', 'Himpunan dan kepengurusan'],
  ['KEMAHASISWAAN', 'Kemahasiswaan'],
  ['UMUM', 'Lainnya'],
] as const;

export function FormAspirasi() {
  const id = useId();
  const [isi, setIsi] = useState('');
  const [kategori, setKategori] = useState('UMUM');
  const [kontak, setKontak] = useState('');
  const [situs, setSitus] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [terkirim, setTerkirim] = useState(false);

  async function kirim(e: FormEvent) {
    e.preventDefault();
    if (isi.trim().length < 10) {
      setGalat('Tuliskan aspirasi minimal 10 karakter.');
      return;
    }
    setProses(true);
    setGalat(null);
    try {
      const r = await fetch('/api/aspirasi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isi, kategori, kontak, situs }),
      });
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (!r.ok || !j?.ok) {
        setGalat(j?.error?.message ?? 'Aspirasi belum terkirim. Coba lagi.');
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
        data-testid="aspirasi-terkirim"
        className="rounded-xl border border-default bg-panel p-6 text-center"
      >
        <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[var(--success-subtle)] text-[var(--success)]">
          <CheckCircle2 className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-3 text-[20px] leading-7 font-semibold">
          Terima kasih, aspirasi diterima
        </h1>
        <p className="mx-auto mt-2 max-w-md text-[14px] leading-6 text-secondary">
          Departemen Internal akan menindaklanjutinya. Bila Anda menuliskan kontak, kami bisa
          menghubungi Anda.
        </p>
        <Button
          variant="outline"
          className="mt-5"
          onClick={() => {
            setIsi('');
            setKontak('');
            setTerkirim(false);
          }}
        >
          Kirim aspirasi lain
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={kirim}
      noValidate
      className="rounded-xl border border-default bg-panel p-5 sm:p-6"
      data-testid="form-aspirasi"
    >
      <h1 className="text-[22px] leading-8 font-semibold">Sampaikan aspirasi Anda</h1>
      <p className="mt-1 text-[14px] leading-6 text-secondary">
        Untuk seluruh KBM Informatika. Anda tidak perlu masuk akun, dan nama Anda tidak dicatat.
      </p>

      <div className="mt-5 grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-kategori`}>Tentang</Label>
          <Select
            id={`${id}-kategori`}
            placeholder={null}
            value={kategori}
            onChange={(e) => setKategori(e.target.value)}
          >
            {KATEGORI.map(([nilai, label]) => (
              <option key={nilai} value={nilai}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-isi`}>Aspirasi</Label>
          <Textarea
            id={`${id}-isi`}
            name="isi"
            value={isi}
            onChange={(e) => setIsi(e.target.value)}
            maxLength={5000}
            rows={7}
            placeholder="Ceritakan masalah, usulan, atau harapan Anda…"
            data-testid="aspirasi-isi"
          />
          <p className="text-right text-[12px] text-tertiary tabular-nums">{isi.length}/5000</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-kontak`}>
            Kontak <span className="font-normal text-tertiary">(opsional)</span>
          </Label>
          <Input
            id={`${id}-kontak`}
            name="kontak"
            autoComplete="off"
            value={kontak}
            onChange={(e) => setKontak(e.target.value)}
            maxLength={200}
            placeholder="Email atau nomor WhatsApp, bila ingin dihubungi…"
          />
          <p className="text-[12px] leading-4 text-tertiary">
            Kosongkan bila ingin tetap anonim sepenuhnya.
          </p>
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
          <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
          Tersimpan tersandi, hanya dibuka Kadept Internal dan Ketua.
        </p>
        <Button type="submit" loading={proses} data-testid="aspirasi-kirim">
          Kirim aspirasi
        </Button>
      </div>
    </form>
  );
}
