'use client';

/**
 * Panel "Sumber Instagram" di tab Lomba (ADR-085, spec §9): status impor Instagram Graph API, tombol
 * "Ambil sekarang", akun sumber, dan postingan yang gagal dibaca. Hanya untuk pengelola daftar lomba.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AtSign, ExternalLink, Plus, RefreshCw, RotateCcw } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { StatusPanelIg } from '@/lib/ig/panel';
import { formatTanggalWaktu } from '@/lib/utils/format-tanggal';

import { panggil } from './aksi';

const LABEL_HASIL: Record<string, string> = {
  LOMBA_BARU: 'lomba baru',
  DIPERBARUI: 'diperbarui',
  PERPANJANG: 'tenggat diperpanjang',
  REPOST: 'repost',
  BUKAN_LOMBA: 'bukan lomba',
  TENGGAT_LEWAT: 'tenggat lewat',
  DUPLIKAT: 'duplikat',
  GAGAL: 'gagal',
};

// formatTanggalWaktu sudah memuat zona waktu ("… 08.00 WIB").
const waktu = (iso: string | null) => (iso ? formatTanggalWaktu(iso) : '—');

function ringkasHasil(h: Partial<Record<string, number>>): string {
  const bagian = Object.entries(h)
    .filter(([, n]) => n)
    .map(([k, n]) => `${n} ${LABEL_HASIL[k] ?? k.toLowerCase()}`);
  return bagian.length ? bagian.join(', ') : 'belum ada postingan yang dibaca';
}

export function PanelSumberIg() {
  const router = useRouter();
  const [s, setS] = useState<StatusPanelIg | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [akunBaru, setAkunBaru] = useState('');
  // Setelah tombol ditekan, jalan dimulai di belakang layar: tetap muat ulang beberapa kali sampai terlihat berjalan.
  const tunggu = useRef(0);
  const tadiBerjalan = useRef(false);

  const muat = useCallback(async () => {
    try {
      const r = await fetch('/api/lomba/ig', { cache: 'no-store' });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; data?: StatusPanelIg; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok || !j.data) return setGalat(j?.error?.message ?? 'Status Instagram tidak dapat dimuat.');
      setGalat(null);
      setS(j.data);
      const berjalan = Boolean(j.data.berjalanSejak);
      if (berjalan) tunggu.current = 0;
      else if (tunggu.current > 0) tunggu.current -= 1;
      if (tadiBerjalan.current && !berjalan) router.refresh(); // jalan selesai: muat lomba baru
      tadiBerjalan.current = berjalan;
    } catch {
      setGalat('Status Instagram tidak dapat dimuat.');
    }
  }, [router]);

  useEffect(() => {
    void muat();
  }, [muat]);

  const berjalan = Boolean(s?.berjalanSejak);
  useEffect(() => {
    if (!berjalan && tunggu.current === 0) return;
    const t = setInterval(() => void muat(), 5000);
    return () => clearInterval(t);
  }, [berjalan, muat, s]);

  async function ambil() {
    setSibuk('ambil');
    setPesan(null);
    const h = await panggil<{ dimulai?: boolean; dilewati?: string }>('/api/lomba/ig', 'POST', { aksi: 'ambil' });
    setSibuk(null);
    if (!h.ok) return setPesan(h.pesan);
    setPesan(h.data.dilewati ? 'Impor sedang berjalan. Tunggu sampai selesai.' : 'Impor dimulai. Status diperbarui otomatis.');
    tunggu.current = 3;
    await muat();
  }

  async function ubah(jalur: string, method: 'POST' | 'PATCH', body: unknown, kunci: string) {
    setSibuk(kunci);
    setPesan(null);
    const h = await panggil(jalur, method, body);
    setSibuk(null);
    if (!h.ok) setPesan(h.pesan);
    await muat();
    return h.ok;
  }

  async function tambah(e: FormEvent) {
    e.preventDefault();
    if (await ubah('/api/lomba/ig/akun', 'POST', { username: akunBaru }, 'tambah')) setAkunBaru('');
  }

  const t = s?.token;
  return (
    <section data-testid="ig-panel" aria-labelledby="ig-panel-judul" className="flex flex-col gap-2 rounded-lg border border-default p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ig-panel-judul" className="flex items-center gap-1.5 text-[14px] font-medium text-primary">
          <AtSign aria-hidden="true" className="size-4" />
          Sumber Instagram
        </h3>
        {s?.siap ? (
          <Button
            variant="outline"
            size="sm"
            loading={sibuk === 'ambil'}
            disabled={berjalan}
            onClick={() => void ambil()}
            title="Ambil postingan baru dari akun sumber lalu baca dengan AI"
            data-testid="ig-ambil"
          >
            <RefreshCw aria-hidden="true" />
            {berjalan ? 'Sedang berjalan…' : 'Ambil sekarang'}
          </Button>
        ) : null}
      </div>

      {galat ? (
        <p role="alert" className="text-[13px] text-danger">
          {galat}
        </p>
      ) : !s ? (
        <p className="text-[13px] text-tertiary">Memuat status…</p>
      ) : (
        <>
          <p className="text-[13px] text-secondary" role="status">
            {!s.siap
              ? 'Impor Instagram belum disiapkan Admin (token Graph API belum diatur di server). Akun sumber tetap bisa diatur.'
              : berjalan
                ? `Sedang mengambil dan membaca postingan sejak ${waktu(s.berjalanSejak)}.`
                : `Terakhir berhasil mengambil: ${waktu(s.ambilTerakhirOk)}. Jadwal berikutnya: ${waktu(s.jadwalBerikutnya)}.`}
          </p>
          {s.siap && t?.status === 'RUSAK' ? (
            <p role="alert" className="text-[13px] text-danger">
              Token Instagram ditolak Meta{t.galat ? ` (${t.galat})` : ''}. Admin perlu membuat token baru.
            </p>
          ) : null}
          {s.siap && t?.status === 'SAH' && t.sisaHari !== null && t.sisaHari <= 14 ? (
            <p role="alert" className="text-[13px] text-danger">
              {t.berlakuSampai && (!t.aksesDataSampai || t.berlakuSampai <= t.aksesDataSampai)
                ? `Token Instagram berakhir dalam ${Math.max(t.sisaHari, 0)} hari (${waktu(t.berlakuSampai)}). Admin perlu memperbaruinya.`
                : `Izin akses data Instagram berakhir dalam ${Math.max(t.sisaHari, 0)} hari (${waktu(t.aksesDataSampai)}). Admin perlu login ulang di Graph API Explorer lalu membuat token baru.`}
            </p>
          ) : null}
          {s.siap && t?.status === 'TIDAK_DIPERIKSA' ? (
            <p className="text-[12px] text-tertiary">Masa berlaku token belum diperiksa. Pemeriksaan berjalan saat pengambilan berikutnya (butuh App ID dan App Secret di server).</p>
          ) : null}
          {s.jedaSampai ? (
            <p className="text-[13px] text-secondary">Pengambilan ditahan sampai {waktu(s.jedaSampai)} karena batas pemakaian Meta.</p>
          ) : null}
          {s.peringatanAntrean ? (
            <p className="text-[13px] text-secondary">
              Antrean menumpuk ({s.antrean.antre} postingan). Postingan terbaru dibaca lebih dulu.
            </p>
          ) : null}
          {pesan ? (
            <p role="status" className="text-[13px] text-secondary">
              {pesan}
            </p>
          ) : null}

          <details className="text-[13px]">
            <summary className="cursor-pointer text-secondary">Rincian</summary>
            <div className="mt-2 flex flex-col gap-3">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-tertiary">Antrean</dt>
                <dd>
                  {s.antrean.antre} menunggu, {s.antrean.gagal} gagal
                </dd>
                <dt className="text-tertiary">7 hari terakhir</dt>
                <dd>{ringkasHasil(s.antrean.selesai7)}</dd>
                <dt className="text-tertiary">Jalan terakhir</dt>
                <dd>
                  {s.jalanTerakhir
                    ? `${ringkasHasil(s.jalanTerakhir.diproses)} · ${s.jalanTerakhir.ai} panggilan AI${s.jalanTerakhir.galat ? ` · berhenti karena galat: ${s.jalanTerakhir.galat}` : ''}`
                    : 'belum pernah'}
                </dd>
                <dt className="text-tertiary">AI hari ini</dt>
                <dd>
                  {s.aiHariIni.panggilan} panggilan ({s.aiHariIni.visi} membaca poster, {s.aiHariIni.gagal} gagal)
                </dd>
                <dt className="text-tertiary">Kuota Meta</dt>
                <dd>{s.pakaiMeta === null ? '—' : `${s.pakaiMeta}% terpakai`}</dd>
                <dt className="text-tertiary">Token</dt>
                <dd>
                  {t?.berlakuSampai ? `berlaku sampai ${waktu(t.berlakuSampai)}` : t?.status === 'SAH' ? 'tidak kedaluwarsa' : '—'}
                  {t?.aksesDataSampai ? ` · izin data sampai ${waktu(t.aksesDataSampai)}` : ''}
                </dd>
              </dl>

              <div className="flex flex-col gap-1.5">
                <p className="font-medium text-primary">Akun sumber</p>
                <ul className="flex flex-col gap-1">
                  {s.akun.map((a) => (
                    <li key={a.username} data-testid={`ig-akun-${a.username}`} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-2">
                        <a
                          href={`https://www.instagram.com/${a.username}/`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary underline-offset-2 hover:underline"
                        >
                          @{a.username}
                        </a>
                        {a.aktif ? null : <Badge variant="outline">Nonaktif</Badge>}
                        {a.galat ? <span className="text-[12px] text-danger">{a.galat}</span> : null}
                        {a.terakhirOk ? <span className="text-[12px] text-tertiary">ok {waktu(a.terakhirOk)}</span> : null}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={sibuk === `akun:${a.username}`}
                        onClick={() => void ubah('/api/lomba/ig/akun', 'PATCH', { username: a.username, aktif: !a.aktif }, `akun:${a.username}`)}
                      >
                        {a.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                    </li>
                  ))}
                </ul>
                <form onSubmit={(e) => void tambah(e)} className="flex items-end gap-2">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="ig-akun-baru">Tambah akun Instagram</Label>
                    <Input
                      id="ig-akun-baru"
                      value={akunBaru}
                      onChange={(e) => setAkunBaru(e.target.value)}
                      placeholder="@akun_lomba"
                      maxLength={31}
                      autoComplete="off"
                    />
                  </div>
                  <Button type="submit" size="sm" variant="outline" loading={sibuk === 'tambah'} disabled={!akunBaru.trim()}>
                    <Plus aria-hidden="true" />
                    Tambah
                  </Button>
                </form>
                <p className="text-[12px] text-tertiary">Hanya akun Business atau Creator yang bisa dibaca.</p>
              </div>

              {s.gagal.length ? (
                <div className="flex flex-col gap-1.5">
                  <p className="font-medium text-primary">Postingan gagal dibaca</p>
                  <ul className="flex flex-col gap-1">
                    {s.gagal.map((g) => (
                      <li key={g.kode} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex flex-wrap items-center gap-2">
                          <a href={g.permalink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary">
                            @{g.akun} <ExternalLink aria-hidden="true" className="size-3" />
                          </a>
                          {g.galat ? <span className="text-[12px] text-tertiary">{g.galat}</span> : null}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={sibuk === `pos:${g.kode}`}
                          onClick={() => void ubah(`/api/lomba/ig/antrean/${g.kode}`, 'POST', undefined, `pos:${g.kode}`)}
                        >
                          <RotateCcw aria-hidden="true" />
                          Coba lagi
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
