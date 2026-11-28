'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpenText,
  Download,
  ExternalLink,
  FileText,
  Plus,
  Scale,
  Search,
  Trash2,
} from 'lucide-react';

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
import { Textarea } from '@/components/ui/textarea';
import { formatTanggalPendek } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';

export interface KajianTampil {
  id: string;
  judul: string;
  topik: string;
  ringkasan: string;
  tanggal: string | null;
  tautan: string | null;
  nama_berkas: string | null;
  ukuran: number | null;
  penulis: string | null;
  periode: string;
  aktif: boolean;
  created_at: string;
}

export interface FormKajianTampil {
  id: string;
  judul: string;
  status: string;
  responden: number;
  pembuat: string | null;
}

const LABEL_STATUS_FORM: Record<
  string,
  { label: string; tone: 'neutral' | 'success' | 'warning' }
> = {
  DRAF: { label: 'Draf', tone: 'neutral' },
  DIBUKA: { label: 'Dibuka', tone: 'success' },
  DITUTUP: { label: 'Ditutup', tone: 'warning' },
};

const ukuran = (b: number) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;

export function FormKajianBaru({
  buka,
  awal,
  onTutup,
}: {
  buka: boolean;
  /** Prefill dari bahan isu (judul + tautan berita). */
  awal?: { judul?: string; tautan?: string; topik?: string } | null;
  onTutup: (ok: boolean) => void;
}) {
  const id = useId();
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProses(true);
    setGalat(null);
    try {
      const r = await fetch('/api/departemen/kaderisasi/kajian', {
        method: 'POST',
        body: new FormData(e.currentTarget),
      });
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (!r.ok || !j?.ok) return setGalat(j?.error?.message ?? 'Gagal menyimpan. Coba lagi.');
      onTutup(true);
    } catch {
      setGalat('Tidak dapat terhubung ke server.');
    } finally {
      setProses(false);
    }
  }

  return (
    <Dialog open={buka} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-2xl">
        <form
          key={awal?.tautan ?? 'baru'}
          onSubmit={kirim}
          className="grid gap-4"
          noValidate
          data-testid="form-kajian"
        >
          <DialogHeader>
            <DialogTitle>Tambah arsip kajian</DialogTitle>
            <DialogDescription>
              Lampirkan naskah kajian (PDF/DOCX, maks. 15 MB), tautan publikasinya, atau cukup
              ringkasannya. Tersimpan privat untuk Kaderisasi, Ketua, dan Wakil.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-judul`}>Judul kajian</Label>
              <Input
                id={`${id}-judul`}
                name="judul"
                maxLength={300}
                defaultValue={awal?.judul ?? ''}
                placeholder="Mis. Kajian Kebijakan UKT Untirta 2026…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-topik`}>Topik</Label>
              <Input
                id={`${id}-topik`}
                name="topik"
                maxLength={200}
                defaultValue={awal?.topik ?? ''}
                placeholder="Pendidikan, kebijakan kampus…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tanggal`}>Tanggal terbit</Label>
              <Input id={`${id}-tanggal`} name="tanggal" type="date" />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-ringkasan`}>Ringkasan</Label>
              <Textarea
                id={`${id}-ringkasan`}
                name="ringkasan"
                rows={4}
                maxLength={5000}
                placeholder="Latar belakang, sikap HMIF, dan rekomendasi utama…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-tautan`}>Tautan (opsional)</Label>
              <Input
                id={`${id}-tautan`}
                name="tautan"
                type="url"
                maxLength={1000}
                defaultValue={awal?.tautan ?? ''}
                placeholder="https://…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-berkas`}>Berkas (opsional)</Label>
              <Input
                id={`${id}-berkas`}
                name="berkas"
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="h-auto py-1.5"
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
              Simpan kajian
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DaftarFormKajian({
  data,
  bolehTulis,
}: {
  data: readonly FormKajianTampil[];
  bolehTulis: boolean;
}) {
  return (
    <section
      aria-labelledby="judul-form-kajian"
      className="flex flex-col gap-3 rounded-xl border border-default bg-panel p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-secondary">
            <Scale className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="judul-form-kajian" className="text-[15px] font-semibold text-primary">
              Survei pendapat KBM
            </h2>
            <p className="mt-0.5 text-[13px] leading-5 text-secondary">
              Form kategori Kajian: jawaban anonim, hasilnya jadi bahan naskah kajian.
            </p>
          </div>
        </div>
        {bolehTulis ? (
          <Button asChild size="sm" variant="outline">
            <Link href="/form/baru" data-testid="kajian-form-baru">
              <Plus aria-hidden="true" />
              Buat form kajian
            </Link>
          </Button>
        ) : null}
      </div>
      {data.length === 0 ? (
        <p className="text-[13px] text-tertiary">
          Belum ada form kajian di periode ini. Pilih kategori “Kajian” saat membuat form.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {data.map((f) => {
            const s = LABEL_STATUS_FORM[f.status] ?? { label: f.status, tone: 'neutral' as const };
            return (
              <li key={f.id} className="flex items-center gap-3 py-2">
                <Link
                  href={`/form/${f.id}`}
                  className="min-w-0 flex-1 truncate text-[14px] font-medium text-primary hover:underline"
                >
                  {f.judul}
                </Link>
                <span className="text-[12px] text-tertiary tabular-nums">
                  {f.responden} responden
                </span>
                <Badge variant="soft" tone={s.tone}>
                  {s.label}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function PanelKajian({
  data,
  form,
  bolehTulis,
}: {
  data: readonly KajianTampil[];
  form: readonly FormKajianTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState('');
  const [hapus, setHapus] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return data;
    return data.filter((k) =>
      [k.judul, k.topik, k.ringkasan, k.periode].some((s) => s.toLowerCase().includes(q)),
    );
  }, [data, cari]);

  async function hapusSatu(id: string) {
    setHapus(id);
    const h = await panggil(`/api/departemen/kaderisasi/kajian/${id}`, 'DELETE');
    setHapus(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <DaftarFormKajian data={form} bolehTulis={bolehTulis} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-tertiary"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Cari kajian"
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari judul, topik, periode…"
            className="h-8 pl-8 text-[13px]"
          />
        </div>
        {bolehTulis ? (
          <Button size="sm" onClick={() => setBuka(true)} data-testid="kajian-tambah">
            <Plus aria-hidden="true" />
            Tambah kajian
          </Button>
        ) : null}
      </div>
      {pesan ? (
        <p role="alert" className="text-[13px] text-danger">
          {pesan}
        </p>
      ) : null}

      {tampil.length === 0 ? (
        <Empty className="min-h-[240px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpenText aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>
              {data.length ? 'Tidak ada kajian yang cocok' : 'Belum ada arsip kajian'}
            </EmptyTitle>
            <EmptyDescription>
              {data.length
                ? 'Coba kata kunci lain.'
                : 'Simpan naskah kajian yang sudah terbit supaya kabinet berikutnya bisa melanjutkannya.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" data-testid="kajian-daftar">
          {tampil.map((k) => (
            <li
              key={k.id}
              className="flex flex-col gap-2 rounded-xl border border-default bg-panel p-4"
            >
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-secondary">
                  <FileText className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[14px] leading-5 font-semibold text-primary">{k.judul}</h3>
                  <p className="mt-0.5 text-[12px] text-tertiary">
                    {[
                      k.topik || null,
                      k.tanggal ? formatTanggalPendek(k.tanggal) : null,
                      k.penulis ? `oleh ${k.penulis}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {!k.aktif ? (
                  <Badge variant="outline" className="shrink-0">
                    {k.periode}
                  </Badge>
                ) : null}
              </div>
              {k.ringkasan ? (
                <p className="line-clamp-3 text-[13px] leading-5 whitespace-pre-line text-secondary">
                  {k.ringkasan}
                </p>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                {k.nama_berkas ? (
                  <Button asChild variant="outline" size="sm">
                    <a
                      href={`/api/departemen/kaderisasi/kajian/${k.id}`}
                      download
                      aria-label={`Unduh ${k.judul}`}
                    >
                      <Download aria-hidden="true" />
                      {k.ukuran ? ukuran(k.ukuran) : 'Unduh'}
                    </a>
                  </Button>
                ) : null}
                {k.tautan ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={k.tautan} target="_blank" rel="noopener noreferrer">
                      <ExternalLink aria-hidden="true" />
                      Buka tautan
                    </a>
                  </Button>
                ) : null}
                {bolehTulis && k.aktif ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ml-auto"
                    aria-label={`Hapus ${k.judul}`}
                    loading={hapus === k.id}
                    onClick={() => void hapusSatu(k.id)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <FormKajianBaru
        buka={buka}
        onTutup={(ok) => {
          setBuka(false);
          if (ok) router.refresh();
        }}
      />
    </div>
  );
}
