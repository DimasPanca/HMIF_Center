'use client';

/**
 * Pemberitahuan pencatatan Rapat Daring (ADR-084): banner selama pencatatan menyala, dan layar persetujuan sekali
 * setiap pencatatan dinyalakan (atau saat masuk ketika sudah menyala). Ucapan peserta baru dicatat setelah setuju.
 * Test id: rapat-catat-aktif, rapat-catat-setuju.
 */
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export const TEKS_PERSETUJUAN =
  'Rapat ini sedang dicatat. Ucapan Anda diubah menjadi teks oleh peramban (Chrome mengirim suara ke layanan Google) dan dirangkum AI untuk notulensi.';

export function BannerCatat({
  catat,
  setuju,
  onSetuju,
  onKeluar,
}: {
  catat: boolean;
  setuju: boolean;
  onSetuju: () => void;
  onKeluar: () => void;
}) {
  if (!catat) return null;
  return (
    <>
      <p data-testid="rapat-catat-aktif" role="status" className="flex items-start gap-2 rounded-[8px] border border-default bg-panel px-3 py-2 text-[13px]">
        <span aria-hidden="true" className="mt-[5px] size-2 shrink-0 rounded-full bg-[var(--danger)]" />
        <span>
          <span className="font-medium">Sedang dicatat:</span>{' '}
          <span className="text-secondary">ucapan peserta yang mikrofonnya menyala diubah menjadi teks untuk draf notulensi.</span>
        </span>
      </p>
      {/* Menutup (Escape, klik di luar) bukan persetujuan: peserta harus memilih salah satu tombol. */}
      <Dialog open={!setuju} onOpenChange={() => undefined}>
        <DialogContent
          data-testid="rapat-catat-setuju"
          showCloseButton={false}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>Rapat sedang dicatat</DialogTitle>
            <DialogDescription>{TEKS_PERSETUJUAN}</DialogDescription>
          </DialogHeader>
          <p className="text-[13px] text-secondary">
            Ucapan hanya dicatat saat mikrofon Anda menyala. Transkrip dihapus otomatis 30 hari setelah rapat selesai.
          </p>
          <DialogFooter>
            <Button variant="secondary" onClick={onKeluar}>
              Keluar dari rapat
            </Button>
            <Button onClick={onSetuju}>Mengerti</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
