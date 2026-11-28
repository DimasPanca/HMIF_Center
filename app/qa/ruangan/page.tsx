import { notFound } from 'next/navigation';

import { HarnessRuangan } from './HarnessRuangan';

/** Harness form peminjaman ruangan (hanya di luar produksi): data tetap, tanpa database. */
export default function RuanganQaPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <HarnessRuangan />;
}
