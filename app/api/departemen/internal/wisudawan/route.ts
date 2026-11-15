import { hapusGelombang, tempelWisudawan } from '@/lib/departemen/internal/wisudawan';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

/** `{ gelombang, teks }`: tabel yang disalin dari situs wisuda. */
export async function POST(request: Request) {
  const body = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => tempelWisudawan(tx, k, body), 201);
}

/** `?gelombang=2026-7`: hapus seluruh daftar satu gelombang. */
export async function DELETE(request: Request) {
  const gelombang = new URL(request.url).searchParams.get('gelombang') ?? '';
  return jalankanMutasi(request, (tx, k) => hapusGelombang(tx, k, gelombang));
}
