'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Search,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import {
  BIDANG_BAKAT,
  daftarAngkatan,
  LABEL_BIDANG,
  type BidangBakat,
} from '@/lib/departemen/mikat/bidang';

import { panggil } from '../aksi';

export interface BakatTampil {
  id: string;
  nama: string;
  nim: string;
  angkatan: number;
  bidang: BidangBakat;
  cabang: string;
  bentuk: 'INDIVIDU' | 'TIM';
  nama_tim: string;
  anggota: { nama: string; nim: string }[];
  prestasi: string;
  portofolio: string | null;
  kontak: string;
  status: 'BELUM' | 'SUDAH';
  catatan: string;
  dihubungi_oleh: string | null;
  ada_sertifikat: boolean;
  sertifikat_pdf: boolean;
  created_at: string;
}

function TautanSebar() {
  const [disalin, setDisalin] = useState<string | null>(null);
  const salin = async (url: string, kunci: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setDisalin(kunci);
      setTimeout(() => setDisalin(null), 1800);
    } catch {
      window.prompt('Salin tautan ini:', url);
    }
  };
  return (
    <section
      aria-labelledby="judul-tautan-bakat"
      className="flex flex-col gap-3 rounded-xl border border-default bg-panel p-4"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-secondary">
          <Link2 className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="judul-tautan-bakat" className="text-[15px] font-semibold text-primary">
            Tautan form per angkatan
          </h2>
          <p className="mt-0.5 text-[13px] leading-5 text-secondary">
            Bagikan ke pengurus atau grup angkatan. Tautan angkatan mengisi angkatan otomatis; pengisi tidak perlu
            akun dan bisa melampirkan sertifikat. Halaman yang sama juga memuat form pendataan prestasi.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
          <a href="/bakat" target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" />
            Lihat form
          </a>
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void salin(`${window.location.origin}/bakat`, 'semua')}
          aria-label="Salin tautan form untuk semua angkatan dan pengurus"
          data-testid="salin-bakat-semua"
        >
          {disalin === 'semua' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {disalin === 'semua' ? 'Tersalin' : 'Semua angkatan & pengurus'}
        </Button>
        {daftarAngkatan()
          .slice(0, 6)
          .map((t) => {
            const ok = disalin === String(t);
            return (
              <Button
                key={t}
                variant="outline"
                size="sm"
                onClick={() =>
                  void salin(`${window.location.origin}/bakat?angkatan=${t}`, String(t))
                }
                aria-label={`Salin tautan form angkatan ${t}`}
                data-testid={`salin-bakat-${t}`}
              >
                {ok ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {ok ? 'Tersalin' : `Angkatan ${t}`}
              </Button>
            );
          })}
      </div>
    </section>
  );
}

function Baris({
  b,
  bolehTulis,
  onBerubah,
}: {
  b: BakatTampil;
  bolehTulis: boolean;
  onBerubah: (pesan: string | null) => void;
}) {
  const [catatan, setCatatan] = useState(b.catatan);
  const [sibuk, setSibuk] = useState<string | null>(null);

  // Status lokal: catatan yang disimpan saat blur memakai status terbaru, bukan sisa render lama.
  const [status, setStatus] = useState(b.status);

  async function simpan(baru: 'BELUM' | 'SUDAH', cat = catatan) {
    const lama = status;
    setStatus(baru);
    setSibuk(baru);
    const h = await panggil(`/api/departemen/mikat/bakat/${b.id}`, 'PATCH', {
      status: baru,
      catatan: cat,
    });
    setSibuk(null);
    if (!h.ok) setStatus(lama);
    onBerubah(h.ok ? null : h.pesan);
  }

  async function hapus() {
    setSibuk('hapus');
    const h = await panggil(`/api/departemen/mikat/bakat/${b.id}`, 'DELETE');
    setSibuk(null);
    onBerubah(h.ok ? null : h.pesan);
  }

  return (
    <tr className="align-top">
      <td className="px-3 py-2.5 pl-4">
        <p className="font-medium text-primary">{b.nama}</p>
        <p className="font-mono text-[12px] whitespace-nowrap text-tertiary tabular-nums">
          {b.nim} · {b.angkatan}
        </p>
      </td>
      <td className="px-3 py-2.5" data-label="Bakat">
        <span className="grid gap-0.5">
          <span className="font-medium text-primary">{b.cabang}</span>
          <span className="text-[12px] text-secondary">{LABEL_BIDANG[b.bidang]}</span>
          {b.bentuk === 'TIM' ? (
            <span
              className="inline-flex items-center gap-1 text-[12px] whitespace-nowrap text-secondary"
              title={b.anggota.map((a) => `${a.nama} (${a.nim})`).join(', ')}
            >
              <Users className="size-3.5" aria-hidden="true" />
              {b.nama_tim || 'Tim'} · {b.anggota.length + 1} orang
            </span>
          ) : null}
        </span>
      </td>
      <td className="max-w-[18rem] px-3 py-2.5" data-label="Prestasi">
        <span className="grid gap-1">
          <span className="line-clamp-3 text-[13px] leading-5 whitespace-pre-line text-secondary">
            {b.prestasi || '-'}
          </span>
          {b.portofolio ? (
            <a
              href={b.portofolio}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-link hover:underline"
            >
              Portofolio
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          ) : null}
          {b.ada_sertifikat ? (
            <a
              href={`/api/departemen/mikat/bakat/${b.id}/sertifikat`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-link hover:underline"
            >
              Sertifikat{b.sertifikat_pdf ? ' (PDF)' : ''}
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          ) : null}
        </span>
      </td>
      <td className="px-3 py-2.5 whitespace-nowrap text-secondary" data-label="Kontak">
        <span>{b.kontak || '-'}</span>
      </td>
      <td className="px-3 py-2.5" data-label="Tindak lanjut">
        <span className="grid gap-1.5">
          {bolehTulis ? (
            <span className="inline-flex w-fit rounded-lg border border-default bg-subtle p-0.5">
              {(['BELUM', 'SUDAH'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={status === s}
                  aria-label={`${s === 'SUDAH' ? 'Sudah' : 'Belum'} dihubungi: ${b.nama}, ${b.cabang}`}
                  disabled={sibuk !== null}
                  onClick={() => status !== s && void simpan(s)}
                  className={`h-6 rounded-md px-2.5 text-[12px] font-medium transition-colors duration-fast motion-reduce:transition-none ${
                    status === s
                      ? s === 'SUDAH'
                        ? 'bg-[var(--success-subtle)] text-[var(--success)]'
                        : 'bg-panel text-primary shadow-xs'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  {s === 'SUDAH' ? 'Sudah' : 'Belum'}
                </button>
              ))}
            </span>
          ) : (
            <Badge
              variant="soft"
              tone={b.status === 'SUDAH' ? 'success' : 'neutral'}
              className="w-fit"
            >
              {b.status === 'SUDAH' ? 'Sudah dihubungi' : 'Belum'}
            </Badge>
          )}
          {b.dihubungi_oleh ? (
            <span className="text-[12px] text-tertiary">oleh {b.dihubungi_oleh}</span>
          ) : null}
        </span>
      </td>
      <td className="min-w-[12rem] px-3 py-2.5" data-label="Catatan">
        {bolehTulis ? (
          <Input
            aria-label={`Catatan ${b.nama}, ${b.cabang}`}
            value={catatan}
            maxLength={1000}
            onChange={(e) => setCatatan(e.target.value)}
            onBlur={() => catatan !== b.catatan && void simpan(status)}
            placeholder="Mis. diajak tim futsal fakultas…"
            className="h-8 text-[13px]"
          />
        ) : (
          <span className="text-[13px] text-secondary">{b.catatan || '-'}</span>
        )}
      </td>
      {bolehTulis ? (
        <td className="px-3 py-2.5 pr-4" data-label="">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Hapus isian ${b.nama}, ${b.cabang}`}
            loading={sibuk === 'hapus'}
            onClick={() => void hapus()}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </td>
      ) : null}
    </tr>
  );
}

export function PanelBakat({
  data,
  bolehTulis,
}: {
  data: readonly BakatTampil[];
  bolehTulis: boolean;
}) {
  const router = useRouter();
  const [cari, setCari] = useState('');
  const [bidang, setBidang] = useState<'' | BidangBakat>('');
  const [angkatan, setAngkatan] = useState('');
  const [status, setStatus] = useState<'' | 'BELUM' | 'SUDAH'>('');
  const [pesan, setPesan] = useState<string | null>(null);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return data.filter(
      (b) =>
        (!bidang || b.bidang === bidang) &&
        (!angkatan || String(b.angkatan) === angkatan) &&
        (!status || b.status === status) &&
        (!q ||
          [b.nama, b.nim, b.cabang, b.prestasi, b.nama_tim].some((s) =>
            s.toLowerCase().includes(q),
          )),
    );
  }, [data, cari, bidang, angkatan, status]);

  const perBidang = useMemo(() => {
    const m = new Map<BidangBakat, number>();
    for (const b of data) m.set(b.bidang, (m.get(b.bidang) ?? 0) + 1);
    return BIDANG_BAKAT.filter((b) => m.has(b)).map((b) => ({ bidang: b, jumlah: m.get(b)! }));
  }, [data]);
  const sudah = data.filter((b) => b.status === 'SUDAH').length;
  const angkatanAda = [...new Set(data.map((b) => b.angkatan))].sort((a, b) => b - a);

  return (
    <div className="flex flex-col gap-4">
      <TautanSebar />

      {data.length === 0 ? (
        <Empty className="min-h-[240px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Sparkles aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada isian bakat</EmptyTitle>
            <EmptyDescription>
              Salin tautan angkatan di atas lalu bagikan ke grup angkatan. Isian yang masuk muncul
              di sini untuk ditindaklanjuti.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Ringkasan bakat">
            <div className="rounded-xl border border-default bg-panel px-4 py-3">
              <dt className="text-[12px] text-secondary">Isian masuk</dt>
              <dd className="mt-1 text-[22px] leading-7 font-semibold tabular-nums">
                {data.length}
              </dd>
            </div>
            <div className="rounded-xl border border-default bg-panel px-4 py-3">
              <dt className="text-[12px] text-secondary">Sudah dihubungi</dt>
              <dd className="mt-1 text-[22px] leading-7 font-semibold tabular-nums">
                {sudah}
                <span className="text-[14px] font-normal text-tertiary"> / {data.length}</span>
              </dd>
            </div>
            <div className="col-span-2 rounded-xl border border-default bg-panel px-4 py-3">
              <dt className="text-[12px] text-secondary">Per bidang</dt>
              <dd className="mt-1.5 flex flex-wrap gap-1.5">
                {perBidang.map((p) => (
                  <button
                    key={p.bidang}
                    type="button"
                    aria-pressed={bidang === p.bidang}
                    onClick={() => setBidang(bidang === p.bidang ? '' : p.bidang)}
                    className={`inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[12px] transition-colors duration-fast motion-reduce:transition-none ${
                      bidang === p.bidang
                        ? 'border-[var(--primary)] bg-[var(--primary-subtle)] font-medium text-primary'
                        : 'border-default text-secondary hover:bg-subtle'
                    }`}
                  >
                    {LABEL_BIDANG[p.bidang]}
                    <span className="tabular-nums">{p.jumlah}</span>
                  </button>
                ))}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full lg:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-tertiary"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Cari nama, NIM, atau cabang"
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                placeholder="Cari nama, NIM, cabang…"
                className="h-8 pl-8 text-[13px]"
              />
            </div>
            <div className="grid w-full grid-cols-3 gap-2 lg:flex lg:w-auto">
              <Select
                aria-label="Saring bidang"
                placeholder={null}
                value={bidang}
                onChange={(e) => setBidang(e.target.value as typeof bidang)}
                className="h-8 w-full text-[13px] lg:w-44"
              >
                <option value="">Semua bidang</option>
                {BIDANG_BAKAT.map((b) => (
                  <option key={b} value={b}>
                    {LABEL_BIDANG[b]}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Saring angkatan"
                placeholder={null}
                value={angkatan}
                onChange={(e) => setAngkatan(e.target.value)}
                className="h-8 w-full text-[13px] lg:w-36"
              >
                <option value="">Semua angkatan</option>
                {angkatanAda.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Saring tindak lanjut"
                placeholder={null}
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
                className="h-8 w-full text-[13px] lg:w-36"
              >
                <option value="">Semua status</option>
                <option value="BELUM">Belum dihubungi</option>
                <option value="SUDAH">Sudah dihubungi</option>
              </Select>
            </div>
            <Button asChild variant="outline" size="sm" className="lg:ml-auto">
              <a href="/api/departemen/mikat/bakat/ekspor" download data-testid="bakat-ekspor">
                <Download aria-hidden="true" />
                Ekspor Excel
              </a>
            </Button>
          </div>
          {pesan ? (
            <p role="alert" className="text-[13px] text-danger">
              {pesan}
            </p>
          ) : null}

          <div
            data-kartu-hp
            className="relative overflow-x-auto rounded-xl border border-default bg-panel"
          >
            <table
              className="w-full min-w-[1040px] border-collapse text-[13px]"
              data-testid="bakat-tabel"
            >
              <thead className="bg-subtle text-left text-[12px] text-secondary">
                <tr className="border-b border-default">
                  <th className="h-9 px-3 pl-4 font-medium">Mahasiswa</th>
                  <th className="h-9 px-3 font-medium">Bakat</th>
                  <th className="h-9 px-3 font-medium">Prestasi</th>
                  <th className="h-9 px-3 font-medium">Kontak</th>
                  <th className="h-9 px-3 font-medium">Tindak lanjut</th>
                  <th className="h-9 px-3 font-medium">Catatan</th>
                  {bolehTulis ? (
                    <th className="h-9 px-3 pr-4">
                      <span className="sr-only">Aksi</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {tampil.map((b) => (
                  <Baris
                    key={`${b.id}-${b.status}-${b.catatan}-${b.dihubungi_oleh ?? ''}`}
                    b={b}
                    bolehTulis={bolehTulis}
                    onBerubah={(p) => {
                      setPesan(p);
                      router.refresh();
                    }}
                  />
                ))}
              </tbody>
            </table>
            {tampil.length === 0 ? (
              <p className="px-4 py-8 text-center text-[13px] text-tertiary">
                Tidak ada isian yang cocok.
              </p>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
