'use client';

import { useRouter } from 'next/navigation';
import { useId, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  FileArchive,
  FileText,
  ImageIcon,
  Palette,
  Plus,
  Trash2,
  Type,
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
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

import { panggil } from '../aksi';

type Kategori = 'LOGO' | 'PALET' | 'TEMPLAT' | 'FONT' | 'FOTO' | 'LAINNYA';

export interface AsetTampil {
  id: string;
  nama: string;
  kategori: Kategori;
  deskripsi: string;
  warna: { nama: string; hex: string }[];
  nama_berkas: string | null;
  mime: string | null;
  ukuran: number | null;
  pengunggah: string | null;
  updated_at: string;
}

const LABEL_KATEGORI: Record<Kategori, string> = {
  LOGO: 'Logo',
  PALET: 'Palet warna',
  TEMPLAT: 'Templat',
  FONT: 'Font',
  FOTO: 'Foto',
  LAINNYA: 'Lainnya',
};

const PRATINJAU = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
const ukuran = (b: number) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;

/** Sama dengan uraiPalet di server: satu warna per baris, "Nama #RRGGBB". */
function uraiPalet(teks: string) {
  return teks
    .split(/[\r\n;,]+/)
    .map((b) => b.trim())
    .flatMap((b) => {
      const m = b.match(/#?([0-9a-fA-F]{6})\b/);
      if (!m) return [];
      return [
        {
          nama: b
            .replace(m[0], '')
            .replace(/[:\-–=]+\s*$/, '')
            .trim()
            .slice(0, 60),
          hex: `#${m[1]!.toUpperCase()}`,
        },
      ];
    })
    .slice(0, 24);
}

/** Teks gelap atau terang di atas warna `hex` (luminans relatif WCAG). */
function tintaUntuk(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#111827' : '#FFFFFF';
}

function Swatch({ w }: { w: { nama: string; hex: string } }) {
  const [salin, setSalin] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(w.hex);
          setSalin(true);
          setTimeout(() => setSalin(false), 1400);
        } catch {
          /* papan klip tidak tersedia */
        }
      }}
      className="group flex min-w-0 flex-col overflow-hidden rounded-lg border border-default text-left outline-none focus-visible:ring-3 focus-visible:ring-[var(--border-focus)]"
      aria-label={`Salin ${w.hex}${w.nama ? ` (${w.nama})` : ''}`}
    >
      <span
        className="flex h-12 items-end justify-end p-1.5"
        style={{ backgroundColor: w.hex, color: tintaUntuk(w.hex) }}
      >
        {salin ? (
          <Check className="size-3.5" aria-hidden="true" />
        ) : (
          <Copy
            className="size-3.5 opacity-0 transition-opacity group-hover:opacity-80"
            aria-hidden="true"
          />
        )}
      </span>
      <span className="bg-panel px-2 py-1">
        <span className="block truncate text-[11px] text-secondary">{w.nama || ' '}</span>
        <span className="block font-mono text-[11px] text-primary">{w.hex}</span>
      </span>
    </button>
  );
}

function IkonBerkas({ mime }: { mime: string | null }) {
  const Ikon = !mime
    ? Palette
    : mime === 'application/zip'
      ? FileArchive
      : mime.startsWith('font/')
        ? Type
        : mime.startsWith('image/')
          ? ImageIcon
          : FileText;
  return <Ikon className="size-6 text-tertiary" aria-hidden="true" />;
}

function FormAset({ buka, onTutup }: { buka: boolean; onTutup: (ok: boolean) => void }) {
  const id = useId();
  const [kategori, setKategori] = useState<Kategori>('LOGO');
  const [palet, setPalet] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);
  const warna = useMemo(() => uraiPalet(palet), [palet]);

  async function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    data.set('warna', JSON.stringify(warna));
    setProses(true);
    setGalat(null);
    try {
      const r = await fetch('/api/aset', { method: 'POST', body: data });
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (!r.ok || !j?.ok) return setGalat(j?.error?.message ?? 'Gagal menyimpan aset.');
      setPalet('');
      onTutup(true);
    } catch {
      setGalat('Tidak dapat terhubung ke server.');
    } finally {
      setProses(false);
    }
  }

  return (
    <Dialog open={buka} onOpenChange={(b) => !b && !proses && onTutup(false)}>
      <DialogContent className="max-w-lg">
        <form onSubmit={kirim} className="grid gap-4" noValidate data-testid="form-aset">
          <DialogHeader>
            <DialogTitle>Tambah aset</DialogTitle>
            <DialogDescription>
              PNG, JPG, WEBP, SVG, PDF, ZIP, TTF, atau OTF, maksimal 25 MB. Semua pengurus bisa
              mengunduhnya.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-nama`}>Nama aset</Label>
              <Input
                id={`${id}-nama`}
                name="nama"
                maxLength={200}
                placeholder="Mis. Logo Kabinet 2026/2027 (horizontal)…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-kategori`}>Kategori</Label>
              <Select
                id={`${id}-kategori`}
                name="kategori"
                placeholder={null}
                value={kategori}
                onChange={(e) => setKategori(e.target.value as Kategori)}
              >
                {(Object.keys(LABEL_KATEGORI) as Kategori[]).map((k) => (
                  <option key={k} value={k}>
                    {LABEL_KATEGORI[k]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-berkas`}>
                Berkas{' '}
                {kategori === 'PALET' ? (
                  <span className="font-normal text-tertiary">(opsional)</span>
                ) : null}
              </Label>
              <Input
                id={`${id}-berkas`}
                name="berkas"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.svg,.pdf,.zip,.ttf,.otf"
                className="h-auto py-1.5"
              />
            </div>
            {kategori === 'PALET' ? (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor={`${id}-palet`}>Warna</Label>
                <Textarea
                  id={`${id}-palet`}
                  rows={4}
                  value={palet}
                  onChange={(e) => setPalet(e.target.value)}
                  placeholder={'Satu warna per baris, mis.\nNavy HMIF #22408F\nBiru muda #DDEFF8'}
                  className="font-mono text-[13px]"
                />
                {warna.length ? (
                  <div
                    className="grid grid-cols-4 gap-1.5 sm:grid-cols-6"
                    aria-label="Pratinjau palet"
                  >
                    {warna.map((w, i) => (
                      <span
                        key={i}
                        className="h-8 rounded-md border border-default"
                        style={{ backgroundColor: w.hex }}
                        title={`${w.nama} ${w.hex}`}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor={`${id}-deskripsi`}>Keterangan</Label>
              <Input
                id={`${id}-deskripsi`}
                name="deskripsi"
                maxLength={1000}
                placeholder="Kapan dipakai, versi, ukuran minimum…"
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

export function GaleriAset({
  data,
  bolehTulis,
}: {
  data: readonly AsetTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [kategori, setKategori] = useState<'' | Kategori>('');
  const [buka, setBuka] = useState(false);
  const [hapus, setHapus] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);
  const ada = (Object.keys(LABEL_KATEGORI) as Kategori[]).filter((k) =>
    data.some((a) => a.kategori === k),
  );
  const tampil = kategori ? data.filter((a) => a.kategori === kategori) : data;

  async function hapusSatu(a: AsetTampil) {
    setHapus(a.id);
    const h = await panggil(`/api/aset/${a.id}`, 'DELETE');
    setHapus(null);
    setPesan(h.ok ? null : h.pesan);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {ada.length > 1 ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Saring kategori aset">
            {(['', ...ada] as const).map((k) => (
              <button
                key={k || 'semua'}
                type="button"
                aria-pressed={kategori === k}
                onClick={() => setKategori(k)}
                className={cn(
                  'h-7 rounded-full border px-3 text-[12px] transition-colors duration-fast motion-reduce:transition-none',
                  kategori === k
                    ? 'border-[var(--primary)] bg-[var(--primary-subtle)] font-medium text-primary'
                    : 'border-default text-secondary hover:bg-subtle',
                )}
              >
                {k ? LABEL_KATEGORI[k] : `Semua (${data.length})`}
              </button>
            ))}
          </div>
        ) : null}
        {bolehTulis ? (
          <Button
            size="sm"
            className="ml-auto"
            onClick={() => setBuka(true)}
            data-testid="aset-tambah"
          >
            <Plus aria-hidden="true" />
            Tambah aset
          </Button>
        ) : null}
      </div>
      {pesan ? (
        <p role="alert" className="text-[13px] text-danger">
          {pesan}
        </p>
      ) : null}

      {tampil.length === 0 ? (
        <Empty className="min-h-[260px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Palette aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada aset</EmptyTitle>
            <EmptyDescription>
              {bolehTulis
                ? 'Unggah logo kabinet, logo HMIF, logo Untirta, dan simpan palet warna resmi di sini.'
                : 'Departemen Kominfo akan mengunggah logo dan palet warna resmi di sini.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="galeri-aset">
          {tampil.map((a) => (
            <li
              key={a.id}
              className="flex flex-col overflow-hidden rounded-xl border border-default bg-panel"
            >
              {a.warna.length && !a.mime ? (
                <div className="grid grid-cols-3 gap-1.5 border-b border-default bg-subtle p-3 sm:grid-cols-4">
                  {a.warna.map((w, i) => (
                    <Swatch key={`${w.hex}-${i}`} w={w} />
                  ))}
                </div>
              ) : (
                <div className="flex aspect-[16/9] items-center justify-center border-b border-default bg-[repeating-conic-gradient(var(--bg-subtle)_0_25%,var(--bg-panel)_0_50%)] bg-[length:16px_16px]">
                  {a.mime && PRATINJAU.has(a.mime) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- berkas privat lewat rute berizin, bukan aset statis
                    <img
                      src={`/api/aset/${a.id}?pratinjau=1`}
                      alt={a.nama}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain p-4"
                    />
                  ) : (
                    <IkonBerkas mime={a.mime} />
                  )}
                </div>
              )}
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-[14px] leading-5 font-medium text-primary">
                    {a.nama}
                  </p>
                  <Badge variant="outline" className="shrink-0">
                    {LABEL_KATEGORI[a.kategori]}
                  </Badge>
                </div>
                {a.deskripsi ? (
                  <p className="text-[12px] leading-4 text-secondary">{a.deskripsi}</p>
                ) : null}
                {a.warna.length && a.mime ? (
                  <div className="flex gap-1" aria-label="Warna palet">
                    {a.warna.map((w, i) => (
                      <span
                        key={i}
                        className="size-4 rounded-sm border border-default"
                        style={{ backgroundColor: w.hex }}
                        title={`${w.nama} ${w.hex}`}
                      />
                    ))}
                  </div>
                ) : null}
                <div className="mt-auto flex items-center gap-2 pt-1">
                  {a.mime ? (
                    <Button asChild variant="outline" size="sm">
                      <a href={`/api/aset/${a.id}`} download aria-label={`Unduh ${a.nama}`}>
                        <Download aria-hidden="true" />
                        Unduh
                        {a.ukuran ? (
                          <span className="text-tertiary">{ukuran(a.ukuran)}</span>
                        ) : null}
                      </a>
                    </Button>
                  ) : (
                    <span className="text-[12px] text-tertiary">
                      Klik warna untuk menyalin kodenya
                    </span>
                  )}
                  {bolehTulis ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="ml-auto"
                      aria-label={`Hapus ${a.nama}`}
                      loading={hapus === a.id}
                      onClick={() => void hapusSatu(a)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <FormAset
        buka={buka}
        onTutup={(ok) => {
          setBuka(false);
          if (ok) router.refresh();
        }}
      />
    </div>
  );
}
