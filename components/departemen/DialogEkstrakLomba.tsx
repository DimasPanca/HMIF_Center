'use client';

/**
 * Info lomba hybrid (ADR-082): unggah poster ATAU tempel tautan (Instagram, situs penyelenggara), AI
 * membacanya, lalu form "Tambah lomba" terbuka sudah terisi. Tidak ada yang tersimpan sebelum
 * pengurus menekan Simpan di form itu.
 *
 * Test id: ekstrak-lomba-form, ekstrak-lomba-poster, ekstrak-lomba-tautan, ekstrak-lomba-baca,
 * ekstrak-lomba-galat.
 */

import { ImageUp, Sparkles } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cekPoster, type DrafLomba } from '@/lib/radar/urai-ekstrak';

export function DialogEkstrakLomba({
  jenis,
  onTutup,
  onHasil,
}: {
  jenis: 'AKADEMIK' | 'NON_AKADEMIK';
  onTutup: () => void;
  onHasil: (draf: DrafLomba) => void;
}) {
  const id = useId();
  const [poster, setPoster] = useState<File | null>(null);
  const [tautan, setTautan] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  async function baca(e: FormEvent) {
    e.preventDefault();
    setGalat(null);
    if (!poster && !tautan.trim()) return setGalat('Unggah poster atau tempel tautannya.');
    if (poster) {
      const salah = cekPoster(poster);
      if (salah) return setGalat(salah);
    }
    const data = new FormData();
    data.set('jenis', jenis);
    if (poster) data.set('poster', poster);
    else data.set('tautan', tautan.trim());
    setProses(true);
    try {
      const r = await fetch('/api/lomba/ekstrak', { method: 'POST', body: data });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; data?: { draf: DrafLomba }; error?: { message?: string } } | null;
      if (!r.ok || !j?.ok || !j.data) return setGalat(j?.error?.message ?? 'Belum berhasil dibaca. Coba lagi.');
      onHasil(j.data.draf);
    } catch {
      setGalat('Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
    } finally {
      setProses(false);
    }
  }

  return (
    <Dialog open onOpenChange={(b) => !b && !proses && onTutup()}>
      <DialogContent className="max-w-lg">
        <form onSubmit={baca} className="grid gap-4" noValidate aria-busy={proses} data-testid="ekstrak-lomba-form">
          <DialogHeader>
            <DialogTitle>Isi otomatis dari poster atau link</DialogTitle>
            <DialogDescription>
              AI membaca nama lomba, tenggat, hadiah, dan link daftar. Hasilnya muncul di form tambah lomba untuk kamu cek dulu sebelum
              disimpan.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-poster`}>Poster lomba (JPG, PNG, WebP, maks. 4 MB)</Label>
            <Input
              id={`${id}-poster`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={proses}
              onChange={(e) => {
                setPoster(e.target.files?.[0] ?? null);
                setGalat(null);
              }}
              data-testid="ekstrak-lomba-poster"
            />
          </div>
          <p className="text-center text-[12px] text-tertiary">atau</p>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-tautan`}>Link postingan Instagram / halaman lomba</Label>
            <Input
              id={`${id}-tautan`}
              type="url"
              inputMode="url"
              placeholder="https://www.instagram.com/p/…"
              value={tautan}
              maxLength={1000}
              disabled={proses || poster !== null}
              onChange={(e) => setTautan(e.target.value)}
              data-testid="ekstrak-lomba-tautan"
            />
          </div>
          <p className="text-[12px] leading-4 text-secondary">
            Unggah poster lomba saja, bukan dokumen berisi data pribadi. Bila link Instagram tidak terbaca, unggah tangkapan layar
            posternya.
          </p>
          {proses ? (
            <p role="status" className="text-[13px] text-secondary">
              AI sedang membaca. Biasanya 5–20 detik…
            </p>
          ) : null}
          {galat ? (
            <p role="alert" className="text-[13px] text-danger" data-testid="ekstrak-lomba-galat">
              {galat}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={proses} onClick={onTutup}>
              Batal
            </Button>
            <Button type="submit" loading={proses} data-testid="ekstrak-lomba-baca">
              {poster ? <ImageUp aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
              Baca dengan AI
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
