import { hapusPrestasi, suntingPrestasi, ubahStatusDesain } from '@/lib/departemen/prestasi/prestasi';
import { bacaJson, jalankanMutasi } from '@/lib/departemen/rute';

type Params = { params: Promise<{ id: string }> };

/** Kominfo: `{ status_desain }` (ADR-077). */
export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const badan = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => ubahStatusDesain(tx, k, id, badan));
}

/** Internal: sunting data prestasi. */
export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  const badan = await bacaJson(request);
  return jalankanMutasi(request, (tx, k) => suntingPrestasi(tx, k, id, badan));
}

/** Internal: hapus data prestasi beserta berkasnya. */
export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  return jalankanMutasi(request, (tx, k) => hapusPrestasi(tx, k, id));
}
