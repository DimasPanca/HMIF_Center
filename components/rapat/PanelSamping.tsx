'use client';

/**
 * Panel samping ruang rapat (ADR-084): kartu voting terakhir, lalu tab Peserta / Chat / Ruang tunggu (host & co-host).
 * Di layar lebar menjadi kolom kanan; di HP/tablet menjadi lembar yang naik dari bawah. Tab dikendalikan ruang rapat
 * (tombol Peserta/Chat di bilah kontrol). Test id: rapat-panel, rapat-voting, rapat-antrean-tangan,
 * rapat-daftar-peserta, rapat-chat, rapat-lobi-daftar.
 */
import { Hand, MicOff, MoreHorizontal, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { potongTautan, urutanTangan } from '@/lib/rapat/aturan';
import type { PesanRapat, PesertaRapat, VotingRapat } from '@/lib/rapat/skema';

import { inisial } from './GridPeserta';
import type { AksiMasukan } from './useSaluranRapat';

export type TabPanel = 'peserta' | 'chat' | 'lobi';

const jam = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso));

const LABEL_PERAN = { HOST: 'Host', COHOST: 'Co-host', PESERTA: null } as const;

export function PanelSamping({
  peserta,
  pesan,
  voting,
  sayaId,
  peranSaya,
  catat,
  kirim,
  tab,
  onTab,
  onTutup,
  className = '',
}: {
  tab: TabPanel;
  onTab: (t: TabPanel) => void;
  onTutup: () => void;
  className?: string;
  peserta: PesertaRapat[];
  pesan: PesanRapat[];
  voting: VotingRapat[];
  sayaId: string;
  peranSaya: PesertaRapat['peran'];
  catat: boolean;
  kirim: (aksi: AksiMasukan) => Promise<boolean>;
}) {
  const id = useId();
  const host = peranSaya !== 'PESERTA';
  const masuk = peserta.filter((p) => p.status === 'MASUK');
  const lobi = peserta.filter((p) => p.status === 'LOBI');
  const tangan = urutanTangan(masuk);
  const chat = pesan.filter((m) => m.jenis !== 'REAKSI');
  const vote = voting.at(-1);
  const [teks, setTeks] = useState('');
  const bawah = useRef<HTMLLIElement>(null);

  useEffect(() => {
    bawah.current?.scrollIntoView({ block: 'nearest' });
  }, [chat.length]);

  async function kirimChat(e: FormEvent) {
    e.preventDefault();
    const isi = teks.trim();
    if (!isi) return;
    if (await kirim({ jenis: 'chat', teks: isi })) setTeks('');
  }

  return (
    <aside
      data-testid="rapat-panel"
      aria-label="Panel rapat"
      className={`min-h-0 flex-col gap-3 rounded-[12px] border border-default bg-panel p-3 max-xl:fixed max-xl:inset-x-0 max-xl:bottom-0 max-xl:z-40 max-xl:h-[min(78dvh,40rem)] max-xl:rounded-b-none max-xl:shadow-[var(--shadow-lg)] xl:h-[calc(100dvh-11rem)] xl:min-h-[28rem] ${className}`}
    >
      {vote && (
        <section data-testid="rapat-voting" aria-label="Voting" className="space-y-2 rounded-[8px] border border-default p-3">
          <p className="text-[14px] font-medium">{vote.pertanyaan}</p>
          <div className="flex flex-col gap-1.5">
            {vote.opsi.map((o, i) => (
              <Button
                key={i}
                variant={vote.pilihan_saya === i ? 'primary' : 'secondary'}
                size="sm"
                className="justify-between tabular-nums"
                aria-pressed={vote.pilihan_saya === i}
                disabled={!vote.terbuka}
                onClick={() => void kirim({ jenis: 'voting_pilih', voting_id: vote.id, opsi: i })}
              >
                {`${o} · ${vote.jumlah[i] ?? 0}`}
              </Button>
            ))}
          </div>
          <div className="flex items-center justify-between text-[13px] text-secondary">
            <span>{vote.terbuka ? 'Voting dibuka' : 'Voting ditutup'}</span>
            {host && vote.terbuka && (
              <Button variant="ghost" size="sm" onClick={() => void kirim({ jenis: 'voting_tutup', voting_id: vote.id })}>
                Tutup voting
              </Button>
            )}
          </div>
        </section>
      )}

      <Tabs value={tab} onValueChange={(v) => onTab(v as TabPanel)} className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2">
          <TabsList className="min-w-0 flex-1">
            <TabsTrigger value="peserta">Peserta ({masuk.length})</TabsTrigger>
            <TabsTrigger value="chat">Chat</TabsTrigger>
            {host && <TabsTrigger value="lobi">Ruang tunggu ({lobi.length})</TabsTrigger>}
          </TabsList>
          <Button variant="ghost" size="icon-sm" aria-label="Tutup panel" title="Tutup panel" onClick={onTutup}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <TabsContent value="peserta" className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          {tangan.length > 0 && (
            <ol data-testid="rapat-antrean-tangan" aria-label="Antrean angkat tangan" className="space-y-1 rounded-[8px] bg-subtle p-2 text-[14px]">
              {tangan.map((p, i) => (
                <li key={p.id} className="flex items-center gap-1.5">
                  <Hand className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="sr-only">✋</span>
                  {p.nama} ({i + 1})
                </li>
              ))}
            </ol>
          )}
          <ul data-testid="rapat-daftar-peserta" className="space-y-0.5">
            {masuk.map((p) => {
              const kelola = host && p.id !== sayaId && p.peran !== 'HOST';
              return (
                <li key={p.id} className="flex items-center gap-2.5 rounded-[8px] px-2 py-1.5 text-[14px] hover:bg-subtle">
                  <span
                    aria-hidden="true"
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-muted)] text-[11px] font-semibold text-secondary"
                  >
                    {inisial(p.nama)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {p.nama}
                      {p.id === sayaId && <span className="text-secondary"> (Anda)</span>}
                    </span>
                    {(LABEL_PERAN[p.peran] || p.tamu || (host && catat && !p.catat_didukung)) && (
                      <span className="block truncate text-[12px] text-secondary">
                        {[LABEL_PERAN[p.peran], p.tamu ? 'Tamu' : null, host && catat && !p.catat_didukung ? 'ucapan tidak tercatat (peramban tidak mendukung)' : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </span>
                  {p.mic ? null : <MicOff className="size-3.5 shrink-0 text-[var(--danger)]" aria-label="Mikrofon mati" />}
                  {kelola && (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Kelola ${p.nama}`} title={`Kelola ${p.nama}`}>
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="flex w-52 flex-col p-1.5">
                        {p.mic && (
                          <Button variant="ghost" size="sm" className="justify-start" aria-label={`Bisukan ${p.nama}`} onClick={() => void kirim({ jenis: 'bisukan', peserta_id: p.id })}>
                            Bisukan
                          </Button>
                        )}
                        {peranSaya === 'HOST' && !p.tamu && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="justify-start"
                            aria-label={p.peran === 'COHOST' ? `Cabut co-host ${p.nama}` : `Jadikan co-host ${p.nama}`}
                            onClick={() => void kirim({ jenis: 'cohost', peserta_id: p.id, nilai: p.peran !== 'COHOST' })}
                          >
                            {p.peran === 'COHOST' ? 'Cabut co-host' : 'Jadikan co-host'}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="justify-start text-[var(--danger)] hover:text-[var(--danger)]"
                          aria-label={`Keluarkan ${p.nama}`}
                          onClick={() => void kirim({ jenis: 'keluarkan', peserta_id: p.id })}
                        >
                          Keluarkan dari rapat
                        </Button>
                      </PopoverContent>
                    </Popover>
                  )}
                </li>
              );
            })}
          </ul>
        </TabsContent>

        <TabsContent value="chat" className="flex min-h-0 flex-1 flex-col gap-2">
          <ul data-testid="rapat-chat" aria-live="polite" className="min-h-[12rem] flex-1 space-y-2 overflow-y-auto text-[14px]">
            {chat.length === 0 && <li className="text-secondary">Belum ada pesan.</li>}
            {chat.map((m) =>
              m.jenis === 'SISTEM' ? (
                <li key={m.id} className="text-[13px] text-secondary">
                  {m.isi}
                </li>
              ) : (
                <li key={m.id}>
                  <p className="text-[12px] text-secondary">
                    <span className="font-medium text-primary">{m.nama}</span> · {jam(m.dibuat_pada)}
                  </p>
                  <p className="whitespace-pre-wrap break-words">
                    {potongTautan(m.isi).map((b, i) =>
                      b.url ? (
                        <a key={i} href={b.url} target="_blank" rel="noopener noreferrer nofollow" className="text-[var(--primary)] underline">
                          {b.teks}
                        </a>
                      ) : (
                        <span key={i}>{b.teks}</span>
                      ),
                    )}
                  </p>
                </li>
              ),
            )}
            <li ref={bawah} aria-hidden="true" />
          </ul>
          <form onSubmit={kirimChat} className="flex gap-2">
            <label htmlFor={`${id}-chat`} className="sr-only">
              Tulis pesan
            </label>
            <Input id={`${id}-chat`} value={teks} maxLength={1000} placeholder="Tulis pesan…" onChange={(e) => setTeks(e.target.value)} />
            <Button type="submit" size="sm">
              Kirim
            </Button>
          </form>
        </TabsContent>

        {host && (
          <TabsContent value="lobi" className="min-h-0 flex-1 overflow-y-auto">
            {lobi.length === 0 ? (
              <p className="text-[14px] text-secondary">Tidak ada yang menunggu.</p>
            ) : (
              <ul data-testid="rapat-lobi-daftar" className="space-y-1">
                {lobi.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-[8px] px-2 py-1.5 text-[14px]">
                    <span className="min-w-0 flex-1 truncate">
                      {p.nama}
                      {p.tamu && <span className="text-secondary"> · tamu</span>}
                    </span>
                    <Button size="sm" aria-label={`Izinkan ${p.nama}`} onClick={() => void kirim({ jenis: 'izinkan', peserta_id: p.id })}>
                      Izinkan
                    </Button>
                    <Button variant="ghost" size="sm" aria-label={`Tolak ${p.nama}`} onClick={() => void kirim({ jenis: 'tolak', peserta_id: p.id })}>
                      Tolak
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        )}
      </Tabs>
    </aside>
  );
}
