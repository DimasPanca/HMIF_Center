'use client';

import { useState } from 'react';

import { FormPeminjaman } from '@/components/ruangan/FormPeminjaman';
import { Button } from '@/components/ui/button';
import type { BarisBooking, BarisRuangan } from '@/lib/ruangan/service';

const RUANGAN = [
  { id: 'r1', nama: 'Aula FT', kapasitas: 200 },
  { id: 'r2', nama: 'Ruang Sidang Informatika', kapasitas: 40 },
] as unknown as BarisRuangan[];

const BOOKING = [
  {
    id: 'b1',
    ruangan_id: 'r1',
    tanggal: '2026-11-20',
    waktu_mulai: '09:00',
    waktu_selesai: '11:30',
    kegiatan: 'MUSMAIF',
  },
  {
    id: 'b2',
    ruangan_id: 'r1',
    tanggal: '2026-11-20',
    waktu_mulai: '15:00',
    waktu_selesai: null,
    kegiatan: 'Gladi SYNCHRONIZE',
  },
] as unknown as BarisBooking[];

export function HarnessRuangan() {
  const [buka, setBuka] = useState(true);
  return (
    <main className="p-6">
      <h1 className="text-xl font-semibold">Harness peminjaman ruangan</h1>
      <Button className="mt-4" onClick={() => setBuka(true)}>
        Buka form
      </Button>
      <FormPeminjaman
        open={buka}
        onOpenChange={setBuka}
        ruangan={RUANGAN}
        booking={BOOKING}
        tanggalAwal="2026-11-20"
        bolehSurat
        onTersimpan={() => undefined}
        onBuatSurat={async () => undefined}
      />
    </main>
  );
}
