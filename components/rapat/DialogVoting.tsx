'use client';

/** Host membuat voting cepat: pertanyaan + 2–6 opsi (ADR-084). */
import { Plus, X } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function DialogVoting({
  onTutup,
  onBuat,
}: {
  onTutup: () => void;
  onBuat: (pertanyaan: string, opsi: string[]) => Promise<boolean>;
}) {
  const id = useId();
  const [pertanyaan, setPertanyaan] = useState('');
  const [opsi, setOpsi] = useState(['', '']);
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function kirim(e: FormEvent) {
    e.preventDefault();
    const isi = opsi.map((o) => o.trim()).filter(Boolean);
    if (!pertanyaan.trim()) return setGalat('Tulis pertanyaannya.');
    if (isi.length < 2) return setGalat('Isi minimal 2 opsi.');
    setProses(true);
    const ok = await onBuat(pertanyaan.trim(), isi);
    setProses(false);
    if (ok) onTutup();
    else setGalat('Voting belum berhasil dibuat.');
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onTutup()}>
      <DialogContent>
        <form onSubmit={kirim} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Voting cepat</DialogTitle>
            <DialogDescription>Semua peserta yang masuk dapat memilih. Hasilnya ikut tercatat di notulensi.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-q`}>Pertanyaan</Label>
            <Input id={`${id}-q`} value={pertanyaan} maxLength={200} onChange={(e) => setPertanyaan(e.target.value)} autoFocus />
          </div>
          {opsi.map((o, i) => (
            <div key={i} className="space-y-1.5">
              <Label htmlFor={`${id}-o${i}`}>Opsi {i + 1}</Label>
              <div className="flex gap-2">
                <Input
                  id={`${id}-o${i}`}
                  value={o}
                  maxLength={80}
                  onChange={(e) => setOpsi((l) => l.map((x, j) => (j === i ? e.target.value : x)))}
                />
                {opsi.length > 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Hapus opsi ${i + 1}`}
                    onClick={() => setOpsi((l) => l.filter((_, j) => j !== i))}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          ))}
          {opsi.length < 6 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpsi((l) => [...l, ''])}>
              <Plus className="size-4" aria-hidden="true" />
              Tambah opsi
            </Button>
          )}
          {galat && (
            <p role="alert" className="text-[13px] text-[var(--danger)]">
              {galat}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onTutup}>
              Batal
            </Button>
            <Button type="submit" loading={proses}>
              Mulai voting
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
