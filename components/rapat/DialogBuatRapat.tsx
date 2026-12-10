'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function DialogBuatRapat({ onTutup }: { onTutup: () => void }) {
  const id = useId();
  const router = useRouter();
  const [judul, setJudul] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function buat(e: FormEvent) {
    e.preventDefault();
    setGalat(null);
    if (!judul.trim()) return setGalat('Judul rapat wajib diisi.');
    setProses(true);
    try {
      const r = await fetch('/api/rapat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ judul: judul.trim() }),
      });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; data?: { kode: string }; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok || !j.data) return setGalat(j?.error?.message ?? 'Rapat belum berhasil dibuat.');
      router.push(`/rapat/${j.data.kode}`);
    } catch {
      setGalat('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
    } finally {
      setProses(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onTutup()}>
      <DialogContent>
        <form onSubmit={buat} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Buat rapat daring</DialogTitle>
            <DialogDescription>Setelah dibuat, bagikan tautan undangan dari dalam ruang rapat.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-judul`}>Judul rapat</Label>
            <Input id={`${id}-judul`} value={judul} maxLength={120} onChange={(e) => setJudul(e.target.value)} autoFocus />
          </div>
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
              Buat rapat
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
