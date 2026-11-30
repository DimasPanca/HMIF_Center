'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Flame, Lightbulb, RefreshCw, Search, ShieldAlert, Sparkles, TrendingUp } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatTanggalWaktu } from '@/lib/utils/format-tanggal';

import { panggil } from '../aksi';
import { LABEL_FORMAT, type AwalIde, type FormatKonten } from './FormIde';

interface BeritaTren {
  judul: string;
  tautan: string;
  sumber: string;
}
interface TrenGoogle {
  judul: string;
  lalulintas: string;
  berita: BeritaTren[];
  sensitif: boolean;
}
interface TopikRamai {
  topik: string;
  jumlah: number;
  media: number;
  contoh: BeritaTren[];
}
interface Tren {
  google: TrenGoogle[];
  teknologi: TopikRamai[];
  diperbarui: string;
  sumberGagal: string[];
  aiTersedia: boolean;
}
interface IdeTren {
  judul: string;
  format: FormatKonten;
  sudut: string;
  tren: string;
}

async function ambilTren(): Promise<{ ok: true; data: Tren } | { ok: false; pesan: string }> {
  try {
    const r = await fetch('/api/departemen/kominfo/tren', { cache: 'no-store' });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; data?: Tren; error?: { message?: string } } | null;
    if (r.ok && j?.ok && j.data) return { ok: true, data: j.data };
    return { ok: false, pesan: j?.error?.message ?? 'Tren belum bisa dimuat.' };
  } catch {
    return { ok: false, pesan: 'Tidak dapat terhubung ke server.' };
  }
}

function TautanBerita({ b }: { b: BeritaTren }) {
  return (
    <a
      href={b.tautan}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-w-0 items-start gap-1 text-[12px] leading-4 text-secondary hover:text-primary hover:underline"
    >
      <span className="line-clamp-2">
        {b.judul}
        {b.sumber ? <span className="text-tertiary"> · {b.sumber}</span> : null}
      </span>
      <ExternalLink className="mt-0.5 size-3 shrink-0 text-tertiary" aria-hidden="true" />
    </a>
  );
}

/**
 * "Lagi tren" (ADR-074): topik teknologi paling ramai diberitakan, pencarian teratas Google Indonesia,
 * dan ide konten yang disusun AI dari tren itu. Ide bisa langsung dijadikan kartu ide konten.
 */
export function PanelTren({ bolehTulis, onJadikanIde }: { bolehTulis: boolean; onJadikanIde: (awal: AwalIde) => void }) {
  const [tren, setTren] = useState<Tren | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [muat, setMuat] = useState(true);
  const [ide, setIde] = useState<{ ide: IdeTren[]; penyedia: string; dibuat: string } | null>(null);
  const [ideSibuk, setIdeSibuk] = useState(false);
  const [ideGalat, setIdeGalat] = useState<string | null>(null);

  const muatTren = useCallback(async () => {
    setMuat(true);
    setGalat(null);
    const h = await ambilTren();
    setMuat(false);
    if (h.ok) setTren(h.data);
    else setGalat(h.pesan);
  }, []);

  useEffect(() => {
    void muatTren();
  }, [muatTren]);

  async function buatIde(segarkan: boolean) {
    setIdeSibuk(true);
    setIdeGalat(null);
    const h = await panggil<{ ide: IdeTren[]; penyedia: string; dibuat: string }>(
      '/api/departemen/kominfo/tren/ide',
      'POST',
      { segarkan },
    );
    setIdeSibuk(false);
    if (h.ok) setIde(h.data);
    else setIdeGalat(h.pesan);
  }

  if (muat && !tren) {
    return (
      <p role="status" className="rounded-xl border border-default bg-panel px-4 py-6 text-[13px] text-secondary">
        Memuat tren hari ini. Pertama kali bisa sampai 20 detik karena server mengambil beberapa sumber sekaligus…
      </p>
    );
  }
  if (galat && !tren) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-default bg-panel px-4 py-4">
        <p role="alert" className="text-[13px] text-danger">
          {galat}
        </p>
        <Button variant="outline" size="sm" onClick={() => void muatTren()}>
          Coba lagi
        </Button>
      </div>
    );
  }
  if (!tren) return null;

  return (
    <div className="flex flex-col gap-4" data-testid="panel-tren">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-tertiary">
        <span>Diperbarui {formatTanggalWaktu(tren.diperbarui)}</span>
        {tren.sumberGagal.length ? <span>· Belum termuat: {tren.sumberGagal.join(', ')}</span> : null}
        <Button variant="ghost" size="sm" className="ml-auto" loading={muat} onClick={() => void muatTren()}>
          <RefreshCw aria-hidden="true" />
          Muat ulang
        </Button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section aria-labelledby="tren-tekno" className="flex min-w-0 flex-col gap-2 rounded-xl border border-default bg-panel p-4">
          <h2 id="tren-tekno" className="flex items-center gap-2 text-[14px] font-semibold text-primary">
            <Flame className="size-4 text-warning" aria-hidden="true" />
            Topik teknologi paling ramai
          </h2>
          <p className="text-[12px] text-tertiary">Paling sering muncul di judul berita media teknologi 48 jam terakhir.</p>
          {tren.teknologi.length ? (
            <ol className="grid gap-3">
              {tren.teknologi.map((t, i) => (
                <li key={t.topik} className="grid gap-1">
                  <div className="flex items-baseline gap-2">
                    <span className="w-5 shrink-0 text-right text-[12px] text-tertiary tabular-nums">{i + 1}.</span>
                    <span className="font-medium text-primary">{t.topik}</span>
                    <span className="text-[12px] text-tertiary tabular-nums">
                      {t.jumlah} berita · {t.media} media
                    </span>
                    {bolehTulis ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto h-7"
                        onClick={() =>
                          onJadikanIde({
                            judul: `Konten: ${t.topik}`.slice(0, 300),
                            catatan: t.contoh.map((c) => `- ${c.judul}`).join('\n').slice(0, 2000),
                            sumber_tautan: t.contoh[0]?.tautan ?? '',
                            sumber: t.contoh[0]?.sumber ?? '',
                          })
                        }
                      >
                        <Lightbulb aria-hidden="true" />
                        Jadikan ide
                      </Button>
                    ) : null}
                  </div>
                  <div className="grid gap-1 pl-7">
                    {t.contoh.slice(0, 2).map((c) => (
                      <TautanBerita key={c.tautan} b={c} />
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-tertiary">Belum ada topik yang berulang di beberapa media.</p>
          )}
        </section>

        <section aria-labelledby="tren-google" className="flex min-w-0 flex-col gap-2 rounded-xl border border-default bg-panel p-4">
          <h2 id="tren-google" className="flex items-center gap-2 text-[14px] font-semibold text-primary">
            <Search className="size-4 text-accent" aria-hidden="true" />
            Pencarian teratas di Indonesia
          </h2>
          <p className="text-[12px] text-tertiary">
            Google Trends hari ini. Topik bertanda sensitif sebaiknya tidak dijadikan konten himpunan.
          </p>
          {tren.google.length ? (
            <ol className="grid gap-3">
              {tren.google.map((g, i) => (
                <li key={g.judul} className="grid gap-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="w-5 shrink-0 text-right text-[12px] text-tertiary tabular-nums">{i + 1}.</span>
                    <span className="font-medium text-primary capitalize">{g.judul}</span>
                    {g.lalulintas ? (
                      <Badge variant="soft" tone="neutral" className="tabular-nums">
                        <TrendingUp data-slot="badge-icon" aria-hidden="true" />
                        {g.lalulintas} pencarian
                      </Badge>
                    ) : null}
                    {g.sensitif ? (
                      <Badge variant="soft" tone="warning">
                        <ShieldAlert data-slot="badge-icon" aria-hidden="true" />
                        Sensitif
                      </Badge>
                    ) : null}
                  </div>
                  {g.berita[0] ? (
                    <div className="pl-7">
                      <TautanBerita b={g.berita[0]} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-tertiary">Google Trends belum termuat.</p>
          )}
        </section>
      </div>

      <section aria-labelledby="tren-ide" className="flex flex-col gap-3 rounded-xl border border-default bg-subtle p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="tren-ide" className="flex items-center gap-2 text-[14px] font-semibold text-primary">
            <Sparkles className="size-4 text-accent" aria-hidden="true" />
            Ide konten dari tren
          </h2>
          {ide ? (
            <span className="text-[12px] text-tertiary">
              Disusun AI ({ide.penyedia}) {formatTanggalWaktu(ide.dibuat)}
            </span>
          ) : null}
          {bolehTulis && tren.aiTersedia ? (
            <Button
              size="sm"
              variant={ide ? 'outline' : 'primary'}
              className="ml-auto"
              loading={ideSibuk}
              onClick={() => void buatIde(!!ide)}
              data-testid="tren-buat-ide"
            >
              <Sparkles aria-hidden="true" />
              {ide ? 'Buat ulang' : 'Buat ide dari tren'}
            </Button>
          ) : null}
        </div>
        {!tren.aiTersedia ? (
          <p className="text-[13px] text-tertiary">Layanan AI belum dikonfigurasi, jadi ide otomatis belum tersedia.</p>
        ) : !bolehTulis && !ide ? (
          <p className="text-[13px] text-tertiary">Ide dari tren dibuat oleh pengurus Kominfo.</p>
        ) : null}
        {ideGalat ? (
          <p role="alert" className="text-[13px] text-danger">
            {ideGalat}
          </p>
        ) : null}
        {ide ? (
          <ul className="grid gap-2 md:grid-cols-2">
            {ide.ide.map((x) => (
              <li key={x.judul} className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-default bg-panel p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">{LABEL_FORMAT[x.format]}</Badge>
                  <span className="text-[12px] text-tertiary">dari tren: {x.tren}</span>
                </div>
                <p className="font-medium text-primary">{x.judul}</p>
                <p className="text-[13px] leading-5 text-secondary">{x.sudut}</p>
                {bolehTulis ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-1 self-start"
                    onClick={() => onJadikanIde({ judul: x.judul, catatan: x.sudut, format: x.format })}
                  >
                    <Lightbulb aria-hidden="true" />
                    Simpan jadi ide
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : bolehTulis && tren.aiTersedia && !ideSibuk ? (
          <p className="text-[13px] text-tertiary">
            AI membaca tren di atas (topik sensitif dilewati) lalu menyusun 6 ide beserta formatnya.
          </p>
        ) : null}
      </section>
    </div>
  );
}
