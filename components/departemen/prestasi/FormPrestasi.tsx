'use client';

import { useId, useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';

import { UnggahBerkas } from '@/components/shared/UnggahBerkas';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { LABEL_TINGKAT, TINGKAT_PRESTASI, type TingkatPrestasi } from '@/lib/departemen/prestasi/murni';

const AWAL = {
  nama: '',
  nim: '',
  jurusan: 'Informatika',
  tingkat: '' as TingkatPrestasi | '',
  nama_prestasi: '',
  nama_kegiatan: '',
  penyelenggara: '',
  peringkat: '',
  pembimbing: '',
  url_penyelenggara: '',
  tema: '',
  kontak: '',
};

/** Form publik pendataan prestasi (ADR-077). Isiannya masuk ke Kominfo (apresiasi) dan Internal. */
export function FormPrestasi() {
  const id = useId();
  const [n, setN] = useState(AWAL);
  const [foto, setFoto] = useState<File | null>(null);
  const [sertifikat, setSertifikat] = useState<File | null>(null);
  const [situs, setSitus] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const [terkirim, setTerkirim] = useState(false);
  const ubah = <K extends keyof typeof AWAL>(k: K, v: (typeof AWAL)[K]) => {
    setN((x) => ({ ...x, [k]: v }));
    setGalat(null);
  };

  async function kirim(e: FormEvent) {
    e.preventDefault();
    if (!foto) return setGalat('Unggah foto penyerahan penghargaan.');
    setProses(true);
    setGalat(null);
    try {
      const form = new FormData();
      form.set('data', JSON.stringify({ ...n, situs }));
      form.set('foto', foto);
      if (sertifikat) form.set('sertifikat', sertifikat);
      const r = await fetch('/api/prestasi', { method: 'POST', body: form });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok) return setGalat(j?.error?.message ?? 'Isian belum terkirim. Coba lagi.');
      setTerkirim(true);
    } catch {
      setGalat('Tidak dapat terhubung. Periksa koneksi lalu coba lagi.');
    } finally {
      setProses(false);
    }
  }

  if (terkirim) {
    return (
      <div role="status" data-testid="prestasi-terkirim" className="rounded-xl border border-default bg-panel p-6 text-center">
        <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[var(--success-subtle)] text-[var(--success)]">
          <CheckCircle2 className="size-5" aria-hidden="true" />
        </div>
        <h1 className="mt-3 text-[20px] leading-7 font-semibold">Selamat, prestasimu tercatat</h1>
        <p className="mx-auto mt-2 max-w-md text-[14px] leading-6 text-secondary">
          HMIF akan membuat konten apresiasi dan mencatatnya di daftar mahasiswa berprestasi. Kominfo bisa
          menghubungimu lewat nomor yang kamu isi.
        </p>
        <Button
          variant="outline"
          className="mt-5"
          onClick={() => {
            setN((x) => ({ ...AWAL, nama: x.nama, nim: x.nim, jurusan: x.jurusan, kontak: x.kontak }));
            setFoto(null);
            setSertifikat(null);
            setTerkirim(false);
          }}
        >
          Catat prestasi lain
        </Button>
      </div>
    );
  }

  const kolom = (
    k: keyof typeof AWAL,
    label: string,
    props: React.ComponentProps<typeof Input> & { opsional?: boolean } = {},
  ) => {
    const { opsional, ...sisa } = props;
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-${k}`}>
          {label} {opsional ? <span className="font-normal text-tertiary">(opsional)</span> : null}
        </Label>
        <Input id={`${id}-${k}`} value={n[k]} onChange={(e) => ubah(k, e.target.value as never)} {...sisa} />
      </div>
    );
  };

  return (
    <form onSubmit={kirim} noValidate className="rounded-xl border border-default bg-panel p-5 sm:p-6" data-testid="form-prestasi">
      <h1 className="text-[22px] leading-8 font-semibold">Pendataan Prestasi</h1>
      <p className="mt-1 text-[14px] leading-6 text-secondary">
        Untuk pengurus dan mahasiswa Informatika FT Untirta yang meraih prestasi. Satu isian untuk satu prestasi.
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">{kolom('nama', 'Nama lengkap', { autoComplete: 'name', maxLength: 200 })}</div>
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
        {kolom('jurusan', 'Jurusan', { maxLength: 100 })}
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-tingkat`}>Tingkat prestasi</Label>
          <Select
            id={`${id}-tingkat`}
            placeholder="Pilih tingkat"
            value={n.tingkat}
            onChange={(e) => ubah('tingkat', e.target.value as TingkatPrestasi)}
          >
            {TINGKAT_PRESTASI.map((t) => (
              <option key={t} value={t}>
                {LABEL_TINGKAT[t]}
              </option>
            ))}
          </Select>
        </div>
        {kolom('peringkat', 'Peringkat', { maxLength: 100, placeholder: 'Mis. Juara 1, Finalis, Medali Emas', opsional: true })}
        <div className="sm:col-span-2">
          {kolom('nama_prestasi', 'Nama prestasi', { maxLength: 300, placeholder: 'Mis. Juara 1 UI/UX Design Competition' })}
        </div>
        <div className="sm:col-span-2">
          {kolom('nama_kegiatan', 'Nama kegiatan', { maxLength: 300, placeholder: 'Mis. Gemastik XIX 2026' })}
        </div>
        {kolom('penyelenggara', 'Penyelenggara', { maxLength: 300, placeholder: 'Mis. Puspresnas Kemendikbudristek' })}
        {kolom('tema', 'Tema', { maxLength: 300, opsional: true })}
        {kolom('pembimbing', 'Dosen pembimbing/pendamping', { maxLength: 200, opsional: true })}
        {kolom('url_penyelenggara', 'Laman penyelenggara (web/medsos)', {
          type: 'url',
          maxLength: 500,
          placeholder: 'https://…',
          opsional: true,
        })}
        <div className="sm:col-span-2">
          {kolom('kontak', 'No. telepon/WhatsApp', { inputMode: 'tel', maxLength: 20, placeholder: '08…' })}
        </div>
        <div className="sm:col-span-2">
          <UnggahBerkas
            label="Foto penyerahan penghargaan"
            wajib
            bolehPdf={false}
            berkas={foto}
            onUbah={setFoto}
            testId="prestasi-foto"
          />
        </div>
        <div className="sm:col-span-2">
          <UnggahBerkas label="Sertifikat" berkas={sertifikat} onUbah={setSertifikat} testId="prestasi-sertifikat" />
        </div>
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor={`${id}-situs`}>Situs</label>
          <input id={`${id}-situs`} tabIndex={-1} autoComplete="off" value={situs} onChange={(e) => setSitus(e.target.value)} />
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
          Dibaca pengurus Kominfo, Internal, Ketua, dan Wakil.
        </p>
        <Button type="submit" loading={proses} data-testid="prestasi-kirim">
          Kirim
        </Button>
      </div>
    </form>
  );
}
