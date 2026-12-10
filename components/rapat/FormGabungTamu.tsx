'use client';

/** Form tamu tanpa akun: isi nama → menunggu di ruang tunggu (ADR-084). Test id: rapat-gabung-tamu. */
import { useId, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function FormGabungTamu({ kode, onMasuk }: { kode: string; onMasuk: () => void }) {
  const id = useId();
  const [nama, setNama] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function gabung(e: FormEvent) {
    e.preventDefault();
    setGalat(null);
    if (nama.trim().length < 2) return setGalat('Tulis nama Anda (minimal 2 huruf).');
    setProses(true);
    try {
      const r = await fetch(`/api/rapat/tamu/${kode}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nama: nama.trim() }),
      });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok) return setGalat(j?.error?.message ?? 'Belum berhasil bergabung. Coba lagi.');
      onMasuk();
    } catch {
      setGalat('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
    } finally {
      setProses(false);
    }
  }

  return (
    <form data-testid="rapat-gabung-tamu" onSubmit={gabung} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-nama`}>Nama Anda</Label>
        <Input
          id={`${id}-nama`}
          value={nama}
          maxLength={60}
          autoComplete="name"
          onChange={(e) => setNama(e.target.value)}
          autoFocus
        />
        <p className="text-[13px] text-secondary">Nama ini terlihat oleh peserta lain. Host akan mengizinkan Anda masuk.</p>
      </div>
      {galat && (
        <p role="alert" className="text-[13px] text-[var(--danger)]">
          {galat}
        </p>
      )}
      <Button type="submit" loading={proses} className="w-full">
        Gabung
      </Button>
    </form>
  );
}
