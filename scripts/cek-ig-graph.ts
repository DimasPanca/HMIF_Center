/**
 * cek-ig-graph — uji SUNGGUHAN integrasi Instagram Graph API (ADR-085). Inilah bukti integrasi; tes unit
 * dan e2e memakai tiruan.
 *
 *   npm run uji -- npx tsx scripts/cek-ig-graph.ts [akun ...] [--tanpa-jalan]
 *
 * - Kredensial Meta & kunci AI dibaca dari `.env.local` (diisi pemilik); database tetap `hmif_uji`
 *   dari `.env.test`. Menolak berjalan di luar `npm run uji` atau terhadap database produksi `neondb`.
 * - Langkah: periksa token (debug_token) → untuk tiap akun (bawaan `infolomba`) ambil 1 halaman lalu
 *   halaman kedua lewat kursor → satu jalan impor penuh (`jalankanImporIg`) ke `hmif_uji`.
 * - Token, app secret, dan caption tidak pernah dicetak. Kode keluar: 0 lulus, 1 gagal, 2 token belum diisi.
 */
import { bacaBerkasEnv } from './jaga-produksi';

const KUNCI_DISALIN = /^(INSTAGRAM_|META_|IG_|GEMINI_|GROQ_|OPENROUTER_|CLOUDFLARE_(ACCOUNT_ID|API_TOKEN)$|SAMBANOVA_|NVIDIA_)/;

function berhenti(pesan: string, kode: number): never {
  process.stderr.write(`\n  cek-ig-graph: ${pesan}\n\n`);
  process.exit(kode);
}

const baris = (label: string, nilai: unknown) => console.log(`  ${label.padEnd(22)} ${nilai}`);

async function utama() {
  if (process.env.HMIF_ENV !== 'uji') berhenti('jalankan lewat `npm run uji -- npx tsx scripts/cek-ig-graph.ts`.', 1);
  for (const [k, v] of Object.entries(bacaBerkasEnv()))
    if (KUNCI_DISALIN.test(k) && !process.env[k]) process.env[k] = v;

  const { igSiap, konfigIg } = await import('@/lib/ig/konfig');
  const k = konfigIg();
  if (!k.token) berhenti('INSTAGRAM_ACCESS_TOKEN belum diisi di .env.local (lihat docs/ai/ENV_SETUP.md § Instagram).', 2);
  if (!igSiap(k)) berhenti('INSTAGRAM_BUSINESS_ACCOUNT_ID belum diisi atau tidak valid.', 2);

  const { db } = await import('@/lib/db/client');
  const [d] = await db.$queryRaw<{ d: string }[]>`SELECT current_database()::text AS d`;
  if (d!.d === 'neondb') berhenti('DITOLAK: database produksi. Jalankan lewat `npm run uji --`.', 1);

  const { ambilHalaman, periksaToken } = await import('@/lib/ig/graph');
  const { jalankanImporIg } = await import('@/lib/ig/jalan');
  const argumen = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const akun = argumen.length ? argumen.map((a) => a.replace(/^@/, '').toLowerCase()) : ['infolomba'];
  const masalah: string[] = [];

  console.log(`\n  Instagram Graph API ${k.versi} · database ${d!.d}\n`);
  const t = await periksaToken(k);
  if (!t) baris('token', 'tidak diperiksa (META_APP_ID / META_APP_SECRET belum diisi)');
  else {
    baris('token sah', t.sah);
    baris('token abadi', t.abadi);
    baris('berlaku sampai', t.berlakuSampai?.toISOString() ?? '-');
    baris('akses data sampai', t.aksesDataSampai?.toISOString() ?? '-');
    if (t.galat) baris('galat token', t.galat);
    if (!t.sah) masalah.push('token tidak sah');
  }

  for (const u of akun) {
    console.log(`\n  @${u}`);
    const h1 = await ambilHalaman(k, u, 10, undefined);
    if (!h1.ok) {
      baris('halaman 1', `GAGAL ${h1.golongan}: ${h1.pesan}`);
      masalah.push(`@${u}: ${h1.golongan}`);
      continue;
    }
    const jenis = h1.pos.reduce<Record<string, number>>((m, p) => ({ ...m, [p.jenis]: (m[p.jenis] ?? 0) + 1 }), {});
    baris('halaman 1', `${h1.pos.length} postingan ${JSON.stringify(jenis)}`);
    baris('terbaru', h1.pos[0] ? `${h1.pos[0].waktu} ${h1.pos[0].permalink}` : '-');
    baris('ada gambar', h1.pos.filter((p) => p.gambar.length).length);
    baris('kuota Meta', `${h1.pakai.persen}%${h1.pakai.pulihMenit ? `, pulih ${h1.pakai.pulihMenit} mnt` : ''}`);
    if (!h1.pos.length) masalah.push(`@${u}: tidak ada postingan`);
    if (!h1.setelah) {
      baris('halaman 2', 'tidak ada kursor');
      continue;
    }
    const h2 = await ambilHalaman(k, u, 10, h1.setelah);
    if (!h2.ok) {
      baris('halaman 2', `GAGAL ${h2.golongan}: ${h2.pesan}`);
      masalah.push(`@${u}: kursor ${h2.golongan}`);
      continue;
    }
    const urut = h2.pos.every((p) => !h1.pos.at(-1) || p.waktu <= h1.pos.at(-1)!.waktu);
    baris('halaman 2', `${h2.pos.length} postingan, lebih lama dari halaman 1: ${urut}`);
    if (!urut) masalah.push(`@${u}: urutan kursor tidak sesuai`);
  }

  if (!process.argv.includes('--tanpa-jalan')) {
    console.log('\n  Satu jalan impor penuh (pemicu penjadwal) ke database uji…');
    const r = await jalankanImporIg({ pemicu: 'penjadwal' });
    console.log(JSON.stringify(r, null, 2).replace(/^/gm, '  '));
    if (r.dilewati) masalah.push(`jalan dilewati: ${r.dilewati}`);
    if (r.akun.some((a) => a.galat)) masalah.push('ada akun gagal diambil dalam jalan');
  }

  await db.$disconnect();
  if (masalah.length) berhenti(`GAGAL — ${masalah.join('; ')}`, 1);
  console.log('\n  LULUS — integrasi Instagram Graph API berjalan dengan kredensial sungguhan.\n');
}

void utama().catch((e: unknown) => berhenti(e instanceof Error ? e.message : String(e), 1));
