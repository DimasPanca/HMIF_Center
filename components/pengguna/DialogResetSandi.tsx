'use client';

/**
 * Admin menyetel password sementara untuk pengguna yang lupa password (ADR-081). Pengguna wajib
 * menggantinya saat masuk berikutnya; semua sesinya langsung diakhiri.
 *
 * Test id: reset-sandi-form, reset-sandi-baru, reset-sandi-ulang, reset-sandi-acak, reset-sandi-simpan,
 * reset-sandi-galat.
 */

import { Copy, Eye, EyeOff, KeyRound, Shuffle } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { RingkasPengguna } from '@/lib/auth/invitation';
import { kataSandi } from '@/lib/auth/skema-pengguna';

/** Tanpa huruf/angka yang mudah tertukar (0/O, 1/l/I) supaya mudah didiktekan. */
const HURUF = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const ANGKA = '23456789';

/** Password sementara acak 12 karakter, pasti berisi huruf dan angka. */
export function buatSandiAcak(acak: (n: number) => Uint32Array = (n) => crypto.getRandomValues(new Uint32Array(n))): string {
  const semua = HURUF + ANGKA;
  const r = acak(12);
  const c = Array.from(r, (x) => semua[x % semua.length]!);
  c[0] = HURUF[r[0]! % HURUF.length]!;
  c[11] = ANGKA[r[11]! % ANGKA.length]!;
  return c.join('');
}

interface DialogResetSandiProps {
  pengguna: RingkasPengguna;
  onTutup: () => void;
  onBerhasil: (pesan: string) => void;
}

export function DialogResetSandi({ pengguna, onTutup, onBerhasil }: DialogResetSandiProps) {
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [tampil, setTampil] = useState(false);
  const [mengirim, setMengirim] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  function acak() {
    const s = buatSandiAcak();
    setBaru(s);
    setUlang(s);
    setTampil(true);
    setGalat(null);
  }

  async function simpan(e: FormEvent) {
    e.preventDefault();
    setGalat(null);
    const cek = kataSandi.max(128, 'Password maksimal 128 karakter.').safeParse(baru);
    if (!cek.success) return setGalat(cek.error.issues[0]?.message ?? 'Password tidak valid.');
    if (baru !== ulang) return setGalat('Ulangi password dengan sama persis.');
    setMengirim(true);
    try {
      const r = await fetch(`/api/users/${pengguna.id}/reset-sandi`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sandi_baru: baru }),
      });
      const isi = (await r.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
      if (!r.ok || !isi?.ok) {
        setGalat(isi?.error?.message ?? 'Password belum dapat direset. Coba lagi.');
        return;
      }
      onBerhasil(`Password sementara ${pengguna.nama_lengkap} sudah disetel. Berikan langsung kepadanya; ia wajib menggantinya saat masuk.`);
    } catch {
      setGalat('Tidak dapat menghubungi server. Coba lagi.');
    } finally {
      setMengirim(false);
    }
  }

  return (
    <Dialog open onOpenChange={(buka) => !buka && !mengirim && onTutup()}>
      <DialogContent className="max-w-lg">
        <form className="grid gap-4" onSubmit={simpan} noValidate aria-busy={mengirim} data-testid="reset-sandi-form">
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              {pengguna.nama_lengkap} · NIM {pengguna.nim}. Setel password sementara; semua perangkat yang masih masuk akan keluar, dan ia wajib
              membuat password baru saat masuk berikutnya.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reset-baru" required>Password sementara</Label>
              <Input
                id="reset-baru"
                type={tampil ? 'text' : 'password'}
                autoComplete="new-password"
                value={baru}
                maxLength={128}
                onChange={(e) => setBaru(e.target.value)}
                data-testid="reset-sandi-baru"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reset-ulang" required>Ulangi</Label>
              <Input
                id="reset-ulang"
                type={tampil ? 'text' : 'password'}
                autoComplete="new-password"
                value={ulang}
                maxLength={128}
                onChange={(e) => setUlang(e.target.value)}
                data-testid="reset-sandi-ulang"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" onClick={acak} data-testid="reset-sandi-acak">
              <Shuffle aria-hidden="true" /> Buat acak
            </Button>
            <Button type="button" variant="ghost" onClick={() => setTampil((t) => !t)} aria-pressed={tampil}>
              {tampil ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />} {tampil ? 'Sembunyikan' : 'Tampilkan'}
            </Button>
            {baru ? (
              <Button type="button" variant="ghost" onClick={() => void navigator.clipboard?.writeText(baru)}>
                <Copy aria-hidden="true" /> Salin
              </Button>
            ) : null}
          </div>
          <p className="text-[12px] leading-4 text-secondary">Minimal 8 karakter, berisi huruf dan angka. Sampaikan langsung ke pemilik akun, jangan di grup.</p>
          {galat ? (
            <p role="alert" className="text-[13px] text-danger" data-testid="reset-sandi-galat">
              {galat}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onTutup} disabled={mengirim}>
              Batal
            </Button>
            <Button type="submit" loading={mengirim} data-testid="reset-sandi-simpan">
              <KeyRound aria-hidden="true" />
              Reset password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
