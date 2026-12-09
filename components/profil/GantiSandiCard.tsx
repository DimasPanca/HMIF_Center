'use client';

/**
 * Ganti password akun sendiri (ADR-079). Password awal pengurus dibagikan Admin; kartu ini membuat
 * pemiliknya bisa menggantinya tanpa bantuan siapa pun.
 *
 * Test id: ganti-sandi-form, ganti-sandi-lama, ganti-sandi-baru, ganti-sandi-ulang, ganti-sandi-simpan,
 * ganti-sandi-galat, ganti-sandi-sukses.
 */

import { KeyRound } from 'lucide-react';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { kataSandi } from '@/lib/auth/skema-pengguna';

/**
 * `wajib`: dipakai halaman /ganti-password setelah Admin mereset password (ADR-081). Teksnya menyebut
 * password sementara, dan setelah berhasil pengguna dibawa ke beranda.
 */
export function GantiSandiCard({ wajib = false }: { wajib?: boolean } = {}) {
  const [lama, setLama] = React.useState('');
  const [baru, setBaru] = React.useState('');
  const [ulang, setUlang] = React.useState('');
  const [proses, setProses] = React.useState(false);
  const [galat, setGalat] = React.useState<string | null>(null);
  const [sukses, setSukses] = React.useState(false);
  const id = React.useId();

  async function simpan(e: React.FormEvent) {
    e.preventDefault();
    setGalat(null);
    setSukses(false);
    if (!lama) return setGalat(wajib ? 'Isi password sementara dari Admin.' : 'Isi password lama.');
    const cek = kataSandi.safeParse(baru);
    if (!cek.success) return setGalat(cek.error.issues[0]?.message ?? 'Password baru tidak valid.');
    if (baru !== ulang) return setGalat('Ulangi password baru dengan sama persis.');
    if (baru === lama) return setGalat('Password baru harus berbeda dari password lama.');
    setProses(true);
    try {
      const r = await fetch('/api/auth/ganti-sandi', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sandi_lama: lama, sandi_baru: baru }),
      });
      const isi = (await r.json().catch(() => null)) as { ok?: boolean; error?: { message?: string } } | null;
      if (!r.ok || !isi?.ok) {
        setGalat(isi?.error?.message ?? 'Password belum dapat diganti. Coba lagi.');
        return;
      }
      setLama('');
      setBaru('');
      setUlang('');
      setSukses(true);
      if (wajib) window.location.assign('/');
    } catch {
      setGalat('Tidak dapat menghubungi server. Coba lagi.');
    } finally {
      setProses(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{wajib ? 'Buat password baru' : 'Ganti password'}</CardTitle>
        <CardDescription className="mt-1">
          {wajib
            ? 'Admin baru saja menyetel password sementara untuk akunmu. Masukkan password sementara itu, lalu buat password milikmu sendiri sebelum lanjut.'
            : 'Ganti password awal dari Admin dengan password milikmu sendiri. Perangkat lain yang masih masuk akan keluar otomatis.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={simpan} className="space-y-3" noValidate data-testid="ganti-sandi-form">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-lama`}>{wajib ? 'Password sementara dari Admin' : 'Password lama'}</Label>
            <Input
              id={`${id}-lama`}
              type="password"
              autoComplete="current-password"
              value={lama}
              onChange={(e) => setLama(e.target.value)}
              maxLength={128}
              data-testid="ganti-sandi-lama"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-baru`}>Password baru</Label>
              <Input
                id={`${id}-baru`}
                type="password"
                autoComplete="new-password"
                value={baru}
                onChange={(e) => setBaru(e.target.value)}
                maxLength={128}
                aria-describedby={`${id}-aturan`}
                data-testid="ganti-sandi-baru"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-ulang`}>Ulangi password baru</Label>
              <Input
                id={`${id}-ulang`}
                type="password"
                autoComplete="new-password"
                value={ulang}
                onChange={(e) => setUlang(e.target.value)}
                maxLength={128}
                data-testid="ganti-sandi-ulang"
              />
            </div>
          </div>
          <p id={`${id}-aturan`} className="text-[12px] leading-4 text-secondary">
            Minimal 8 karakter, berisi huruf dan angka.
          </p>
          {galat ? (
            <p role="alert" className="text-[13px] text-danger" data-testid="ganti-sandi-galat">
              {galat}
            </p>
          ) : null}
          {sukses ? (
            <p role="status" className="text-[13px] text-success" data-testid="ganti-sandi-sukses">
              Password berhasil diganti.
            </p>
          ) : null}
          <div className="flex justify-end border-t border-subtle pt-4">
            <Button type="submit" loading={proses} data-testid="ganti-sandi-simpan">
              <KeyRound aria-hidden="true" /> Simpan password baru
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
