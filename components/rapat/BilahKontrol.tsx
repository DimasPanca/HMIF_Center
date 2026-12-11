'use client';

/**
 * Bilah kontrol ruang rapat (ADR-084), dibagi tiga kelompok: perangkat (mic, kamera, layar), interaksi (tangan, reaksi,
 * Lainnya), dan panel (peserta, chat) + keluar. Host & co-host mendapat voting/catat di menu Lainnya dan tombol Akhiri.
 * Di HP, bagi layar & reaksi pindah ke menu Lainnya supaya satu baris cukup. Test id: rapat-kontrol.
 */
import {
  Hand,
  Link2,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  MoreHorizontal,
  NotebookPen,
  PhoneOff,
  Settings2,
  Smile,
  Users,
  Video,
  VideoOff,
  Vote,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { REAKSI } from '@/lib/rapat/skema';

import { MeterSuara } from './PilihPerangkat';

export interface KeadaanKontrol {
  mic: boolean;
  kamera: boolean;
  layar: boolean;
  tangan: boolean;
  catat: boolean;
  host: boolean;
  bisaLayar: boolean;
  jumlahPeserta: number;
  menunggu: number;
  chatBaru: number;
  panel: 'peserta' | 'chat' | null;
}

const BULAT = 'size-10 rounded-full';

function ItemMenu({ onClick, children, className = '' }: { onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-9 w-full items-center gap-2.5 rounded-[6px] px-2.5 text-left text-[14px] text-primary outline-none hover:bg-subtle focus-visible:bg-subtle ${className}`}
    >
      {children}
    </button>
  );
}

export function BilahKontrol({
  k,
  trekMic,
  onMic,
  onKamera,
  onLayar,
  onTangan,
  onReaksi,
  onVoting,
  onCatat,
  onSalin,
  onPerangkat,
  onPanel,
  onKeluar,
  onAkhiri,
}: {
  k: KeadaanKontrol;
  trekMic: MediaStreamTrack | null;
  onMic: () => void;
  onKamera: () => void;
  onLayar: () => void;
  onTangan: () => void;
  onReaksi: (emoji: (typeof REAKSI)[number]) => void;
  onVoting: () => void;
  onCatat: () => void;
  onSalin: () => void;
  onPerangkat: () => void;
  onPanel: (p: 'peserta' | 'chat') => void;
  onKeluar: () => void;
  onAkhiri: () => void;
}) {
  const [konfirmasi, setKonfirmasi] = useState(false);
  const [reaksi, setReaksi] = useState(false);
  const [lainnya, setLainnya] = useState(false);
  const pilih = (fn: () => void) => () => {
    setLainnya(false);
    fn();
  };

  return (
    <div
      data-testid="rapat-kontrol"
      role="toolbar"
      aria-label="Kontrol rapat"
      className="flex items-center justify-center gap-1.5 sm:justify-between sm:gap-3"
    >
      <div className="flex items-center gap-1.5 sm:gap-2">
        <div className="relative">
          <Button
            variant={k.mic ? 'secondary' : 'danger'}
            size="icon"
            className={BULAT}
            aria-label={k.mic ? 'Matikan mikrofon' : 'Nyalakan mikrofon'}
            title={k.mic ? 'Matikan mikrofon' : 'Nyalakan mikrofon'}
            aria-pressed={k.mic}
            onClick={onMic}
          >
            {k.mic ? <Mic className="size-[18px]" aria-hidden="true" /> : <MicOff className="size-[18px]" aria-hidden="true" />}
          </Button>
          {k.mic && trekMic && (
            <div className="pointer-events-none absolute inset-x-2 -bottom-1.5" aria-hidden="true">
              <MeterSuara trek={trekMic} label="Level mikrofon Anda" />
            </div>
          )}
        </div>
        <Button
          variant={k.kamera ? 'secondary' : 'danger'}
          size="icon"
          className={BULAT}
          aria-label={k.kamera ? 'Matikan kamera' : 'Nyalakan kamera'}
          title={k.kamera ? 'Matikan kamera' : 'Nyalakan kamera'}
          aria-pressed={k.kamera}
          onClick={onKamera}
        >
          {k.kamera ? <Video className="size-[18px]" aria-hidden="true" /> : <VideoOff className="size-[18px]" aria-hidden="true" />}
        </Button>
        {k.bisaLayar && (
          <Button
            variant={k.layar ? 'primary' : 'secondary'}
            size="icon"
            className={`${BULAT} hidden sm:inline-flex`}
            aria-label={k.layar ? 'Berhenti berbagi layar' : 'Bagi layar'}
            title={k.layar ? 'Berhenti berbagi layar' : 'Bagi layar'}
            aria-pressed={k.layar}
            onClick={onLayar}
          >
            <MonitorUp className="size-[18px]" aria-hidden="true" />
          </Button>
        )}
        <Button
          variant={k.tangan ? 'primary' : 'secondary'}
          size="icon"
          className={BULAT}
          aria-label={k.tangan ? 'Turunkan tangan' : 'Angkat tangan'}
          title={k.tangan ? 'Turunkan tangan' : 'Angkat tangan'}
          aria-pressed={k.tangan}
          onClick={onTangan}
        >
          <Hand className="size-[18px]" aria-hidden="true" />
        </Button>
        <Popover open={reaksi} onOpenChange={setReaksi}>
          <PopoverTrigger asChild>
            <Button variant="secondary" size="icon" className={`${BULAT} hidden sm:inline-flex`} aria-label="Reaksi" title="Reaksi">
              <Smile className="size-[18px]" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="top" className="flex w-auto gap-1 p-1.5">
            {REAKSI.map((e) => (
              <Button
                key={e}
                variant="ghost"
                size="icon"
                aria-label={`Reaksi ${e}`}
                onClick={() => {
                  onReaksi(e);
                  setReaksi(false);
                }}
              >
                <span className="text-lg" aria-hidden="true">
                  {e}
                </span>
              </Button>
            ))}
          </PopoverContent>
        </Popover>
        <Popover open={lainnya} onOpenChange={setLainnya}>
          <PopoverTrigger asChild>
            <Button variant="secondary" size="icon" className={BULAT} aria-label="Lainnya" title="Lainnya">
              <MoreHorizontal className="size-[18px]" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent side="top" align="center" className="w-64 p-1.5">
            <div className="flex gap-1 border-b border-default px-1 pb-1.5 sm:hidden">
              {REAKSI.map((e) => (
                <Button key={e} variant="ghost" size="icon-sm" aria-label={`Reaksi ${e}`} onClick={pilih(() => onReaksi(e))}>
                  <span aria-hidden="true">{e}</span>
                </Button>
              ))}
            </div>
            <div className="pt-1 sm:pt-0">
              {k.bisaLayar && (
                <ItemMenu onClick={pilih(onLayar)} className="sm:hidden">
                  <MonitorUp className="size-4 text-secondary" aria-hidden="true" />
                  {k.layar ? 'Berhenti berbagi layar' : 'Bagi layar'}
                </ItemMenu>
              )}
              <ItemMenu onClick={pilih(onPerangkat)}>
                <Settings2 className="size-4 text-secondary" aria-hidden="true" />
                Pengaturan perangkat
              </ItemMenu>
              <ItemMenu onClick={pilih(onSalin)}>
                <Link2 className="size-4 text-secondary" aria-hidden="true" />
                Salin tautan undangan
              </ItemMenu>
              {k.host && (
                <>
                  <p className="px-2.5 pb-1 pt-2 text-[12px] font-medium text-secondary">Host</p>
                  <ItemMenu onClick={pilih(onVoting)}>
                    <Vote className="size-4 text-secondary" aria-hidden="true" />
                    Buat voting
                  </ItemMenu>
                  <ItemMenu onClick={pilih(onCatat)}>
                    <NotebookPen className="size-4 text-secondary" aria-hidden="true" />
                    {k.catat ? 'Berhenti catat' : 'Mulai catat'}
                  </ItemMenu>
                </>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <Button
          variant={k.panel === 'peserta' ? 'primary' : 'secondary'}
          size="icon"
          className={`${BULAT} relative`}
          aria-label={`Peserta (${k.jumlahPeserta})${k.menunggu ? `, ${k.menunggu} menunggu` : ''}`}
          title="Peserta"
          aria-pressed={k.panel === 'peserta'}
          onClick={() => onPanel('peserta')}
        >
          <Users className="size-[18px]" aria-hidden="true" />
          <span
            aria-hidden="true"
            className={`absolute -right-1 -top-1 min-w-5 rounded-full px-1 text-[11px] leading-5 tabular-nums ${
              k.menunggu ? 'bg-[var(--warning)] text-[var(--text-inverse)]' : 'border border-default bg-panel text-primary'
            }`}
          >
            {k.menunggu || k.jumlahPeserta}
          </span>
        </Button>
        <Button
          variant={k.panel === 'chat' ? 'primary' : 'secondary'}
          size="icon"
          className={`${BULAT} relative`}
          aria-label={k.chatBaru ? `Chat, ${k.chatBaru} pesan baru` : 'Chat'}
          title="Chat"
          aria-pressed={k.panel === 'chat'}
          onClick={() => onPanel('chat')}
        >
          <MessageSquare className="size-[18px]" aria-hidden="true" />
          {k.chatBaru > 0 && (
            <span aria-hidden="true" className="absolute -right-1 -top-1 min-w-5 rounded-full bg-[var(--primary)] px-1 text-[11px] leading-5 text-[var(--primary-text)] tabular-nums">
              {k.chatBaru > 9 ? '9+' : k.chatBaru}
            </span>
          )}
        </Button>
        <Button variant={k.host ? 'secondary' : 'danger'} className="h-10 rounded-full px-3 sm:px-4" aria-label="Keluar" title="Keluar dari rapat" onClick={onKeluar}>
          <LogOut className="size-[18px]" aria-hidden="true" />
          <span className="hidden sm:inline">Keluar</span>
        </Button>
        {k.host && (
          <>
            <Button variant="danger" className="h-10 rounded-full px-3 sm:px-4" aria-label="Akhiri" title="Akhiri rapat untuk semua" onClick={() => setKonfirmasi(true)}>
              <PhoneOff className="size-[18px]" aria-hidden="true" />
              <span className="hidden sm:inline">Akhiri</span>
            </Button>
            <ConfirmDialog
              open={konfirmasi}
              onOpenChange={setKonfirmasi}
              level="simple"
              title="Akhiri rapat untuk semua?"
              description="Semua peserta dikeluarkan dan rapat tidak bisa dibuka lagi. Bila pencatatan pernah aktif, draf notulensi disiapkan."
              confirmLabel="Akhiri rapat"
              confirmVariant="danger"
              onConfirm={() => {
                setKonfirmasi(false);
                onAkhiri();
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
