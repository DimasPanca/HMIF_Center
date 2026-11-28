'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Check, Copy, Eye, Inbox, LockKeyhole, MessageSquareText } from 'lucide-react';

import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { formatTanggalWaktu } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';

type Status = 'BARU' | 'DIBACA' | 'DITINDAKLANJUTI' | 'SELESAI';

export interface AspirasiTampil {
  id: string;
  isi: string;
  kontak: string | null;
  kategori: string;
  status: Status;
  catatan: string;
  created_at: string;
  rusak: boolean;
}

const LABEL_STATUS: Record<Status, { label: string; tone: BadgeTone }> = {
  BARU: { label: 'Baru', tone: 'warning' },
  DIBACA: { label: 'Dibaca', tone: 'info' },
  DITINDAKLANJUTI: { label: 'Ditindaklanjuti', tone: 'primary' },
  SELESAI: { label: 'Selesai', tone: 'success' },
};

const LABEL_KATEGORI: Record<string, string> = {
  AKADEMIK: 'Akademik',
  FASILITAS: 'Fasilitas',
  ORGANISASI: 'Organisasi',
  KEMAHASISWAAN: 'Kemahasiswaan',
  UMUM: 'Lainnya',
};

function Detail({ a, onSelesai }: { a: AspirasiTampil; onSelesai: () => void }) {
  const [status, setStatus] = useState<Status>(a.status === 'BARU' ? 'DIBACA' : a.status);
  const [catatan, setCatatan] = useState(a.catatan);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function simpan() {
    setProses(true);
    setGalat(null);
    const h = await panggil(`/api/departemen/internal/aspirasi/${a.id}`, 'PATCH', {
      status,
      catatan,
    });
    setProses(false);
    if (!h.ok) setGalat(h.pesan);
    else onSelesai();
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-secondary">
        <Badge variant="outline">{LABEL_KATEGORI[a.kategori] ?? a.kategori}</Badge>
        <span>{formatTanggalWaktu(a.created_at)}</span>
      </div>
      {a.rusak ? (
        <p className="rounded-md bg-[var(--danger-subtle)] p-3 text-[13px] text-primary">
          Isi aspirasi ini tidak bisa dibuka. Kunci sandi di server kemungkinan berganti; hubungi
          pengelola sistem.
        </p>
      ) : (
        <p className="text-[15px] leading-7 whitespace-pre-wrap text-primary">{a.isi}</p>
      )}
      <div className="rounded-lg bg-subtle p-3 text-[13px]">
        <span className="font-medium text-secondary">Kontak pengirim: </span>
        <span className="text-primary">{a.kontak || 'tidak dicantumkan (anonim)'}</span>
      </div>
      <div className="grid gap-3 border-t border-subtle pt-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <label className="grid gap-1.5 text-[13px] font-medium">
          Status
          <Select
            placeholder={null}
            value={status}
            onChange={(e) => setStatus(e.target.value as Status)}
          >
            {(Object.keys(LABEL_STATUS) as Status[]).map((s) => (
              <option key={s} value={s}>
                {LABEL_STATUS[s].label}
              </option>
            ))}
          </Select>
        </label>
        <label className="grid gap-1.5 text-[13px] font-medium">
          Catatan tindak lanjut (tersandi)
          <Textarea
            rows={3}
            value={catatan}
            maxLength={2000}
            onChange={(e) => setCatatan(e.target.value)}
            placeholder="Mis. sudah disampaikan ke prodi pada rapat 20 Nov…"
          />
        </label>
      </div>
      {galat ? (
        <p role="alert" className="text-[13px] text-danger">
          {galat}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button loading={proses} onClick={() => void simpan()} data-testid="aspirasi-simpan">
          Simpan
        </Button>
      </div>
    </div>
  );
}

export function PanelAspirasi({
  data,
  pembaca,
}: {
  data: readonly AspirasiTampil[];
  pembaca: readonly { nama: string; peran: string }[];
}) {
  const router = useRouter();
  const [pilih, setPilih] = useState<string | null>(data[0]?.id ?? null);
  const [saring, setSaring] = useState<'SEMUA' | Status>('SEMUA');
  const [tersalin, setTersalin] = useState(false);
  const tampil = useMemo(
    () => (saring === 'SEMUA' ? data : data.filter((d) => d.status === saring)),
    [data, saring],
  );
  const terpilih = data.find((d) => d.id === pilih) ?? null;
  const baru = data.filter((d) => d.status === 'BARU').length;

  async function salinTautan() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/aspirasi`);
      setTersalin(true);
      setTimeout(() => setTersalin(false), 2000);
    } catch {
      // Clipboard ditolak: tautan tetap terlihat di layar.
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-xl border border-default bg-panel p-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-secondary">
            <LockKeyhole className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 text-[13px] leading-5">
            <p className="font-medium text-primary">Hanya dapat dibaca:</p>
            <p className="text-secondary">
              {pembaca.length
                ? pembaca.map((p) => `${p.nama} (${p.peran})`).join(', ')
                : 'Belum ada Kadept Internal atau Ketua di periode ini.'}
            </p>
            <p className="mt-1 text-tertiary">
              Admin, BPH, Wakil, dan Sekum tidak dapat membukanya. Isi tersimpan tersandi.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <code className="hidden rounded-md bg-subtle px-2 py-1 font-mono text-[12px] text-secondary lg:inline">
            /aspirasi
          </code>
          <Button variant="outline" size="sm" onClick={() => void salinTautan()}>
            {tersalin ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {tersalin ? 'Tersalin' : 'Salin tautan form'}
          </Button>
        </div>
      </section>

      {data.length === 0 ? (
        <Empty className="min-h-[260px] border border-default">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Inbox aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada aspirasi</EmptyTitle>
            <EmptyDescription>
              Bagikan tautan form ke grup angkatan KBM Informatika. Aspirasi yang masuk akan muncul
              di sini.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid min-h-[420px] overflow-hidden rounded-xl border border-default bg-panel lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <div className="flex min-h-0 flex-col border-b border-default lg:border-r lg:border-b-0">
            <div className="flex items-center justify-between gap-2 border-b border-default px-3 py-2">
              <p className="text-[13px] text-secondary">
                <span className="font-medium text-primary tabular-nums">{data.length}</span>{' '}
                aspirasi
                {baru ? <span className="text-[var(--warning)]"> · {baru} baru</span> : null}
              </p>
              <Select
                aria-label="Saring status"
                placeholder={null}
                value={saring}
                onChange={(e) => setSaring(e.target.value as typeof saring)}
                className="h-8 w-36 text-[13px]"
              >
                <option value="SEMUA">Semua status</option>
                {(Object.keys(LABEL_STATUS) as Status[]).map((s) => (
                  <option key={s} value={s}>
                    {LABEL_STATUS[s].label}
                  </option>
                ))}
              </Select>
            </div>
            <ul
              className="max-h-[520px] min-h-0 flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto"
              data-testid="aspirasi-daftar"
            >
              {tampil.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setPilih(a.id)}
                    aria-current={a.id === pilih ? 'true' : undefined}
                    className={cn(
                      'flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors duration-fast hover:bg-subtle motion-reduce:transition-none',
                      a.id === pilih &&
                        'bg-[var(--primary-subtle)] hover:bg-[var(--primary-subtle)]',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Badge variant="outline" tone={LABEL_STATUS[a.status].tone}>
                        {a.status === 'BARU' ? (
                          <span
                            aria-hidden="true"
                            data-slot="badge-icon"
                            className="size-1.5 rounded-full bg-[var(--warning)]"
                          />
                        ) : null}
                        {LABEL_STATUS[a.status].label}
                      </Badge>
                      <span className="ml-auto text-[12px] text-tertiary tabular-nums">
                        {formatTanggalWaktu(a.created_at)}
                      </span>
                    </span>
                    <span className="line-clamp-2 text-[13px] leading-5 text-primary">
                      {a.rusak ? '(tidak dapat dibuka)' : a.isi}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="min-w-0">
            {terpilih ? (
              <Detail key={terpilih.id} a={terpilih} onSelesai={() => router.refresh()} />
            ) : (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 text-[13px] text-secondary">
                <Eye className="size-5" aria-hidden="true" />
                Pilih aspirasi untuk membacanya.
              </div>
            )}
          </div>
        </div>
      )}
      <p className="flex items-center gap-1.5 text-[12px] text-tertiary">
        <MessageSquareText className="size-3.5" aria-hidden="true" />
        Aspirasi tidak pernah dikirim ke AI dan perubahan status dicatat tanpa isi.
      </p>
    </div>
  );
}
