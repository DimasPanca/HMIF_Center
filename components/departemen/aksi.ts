/** Panggilan API Ruang Departemen dari klien: envelope K-02 → `{ ok, pesan, data }`. */
export async function panggil<T = unknown>(
  url: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<{ ok: true; data: T } | { ok: false; pesan: string }> {
  try {
    const r = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = (await r.json().catch(() => null)) as {
      ok?: boolean;
      data?: T;
      error?: { message?: string };
    } | null;
    if (r.ok && j?.ok) return { ok: true, data: j.data as T };
    return { ok: false, pesan: j?.error?.message ?? 'Permintaan gagal. Coba lagi.' };
  } catch {
    return { ok: false, pesan: 'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.' };
  }
}
