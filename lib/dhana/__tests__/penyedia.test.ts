import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RANTAI_PENYEDIA, tanyaAi } from '@/lib/dhana/penyedia';

type Jawab = { status: number; jawaban: string | null; galat?: string };
const penyedia = (nama: string, jawab: Jawab | Error, tersedia = true) => ({
  nama,
  tersedia: () => tersedia,
  tanya: async () => {
    if (jawab instanceof Error) throw jawab;
    return jawab;
  },
});

describe('rantai penyedia AI Dhana (ADR-063)', () => {
  it('penyedia pertama berhasil → dipakai, sisanya tidak dicoba', async () => {
    const r = await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }], { rantai: [penyedia('gemini', { status: 200, jawaban: 'A' }), penyedia('groq', new Error('tak boleh dipanggil'))] });
    expect(r.hasil).toEqual({ jawaban: 'A', penyedia: 'gemini' });
    expect(r.gagal).toEqual([]);
  });

  it('kuota habis (429) → pindah ke berikutnya; galat jaringan → pindah lagi', async () => {
    const r = await tanyaAi(
      's',
      [{ peran: 'pengguna', teks: 'halo' }],
      { rantai: [penyedia('gemini', { status: 429, jawaban: null, galat: 'quota' }), penyedia('groq', new Error('timeout')), penyedia('openrouter', { status: 200, jawaban: 'C' })] },
    );
    expect(r.hasil).toEqual({ jawaban: 'C', penyedia: 'openrouter' });
    expect(r.gagal.map((g) => [g.penyedia, g.status])).toEqual([
      ['gemini', 429],
      ['groq', 0],
    ]);
  });

  it('penyedia tanpa kunci dilewati; semua gagal → hasil null', async () => {
    const r = await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }], { rantai: [penyedia('gemini', { status: 200, jawaban: 'A' }, false), penyedia('groq', { status: 503, jawaban: null })] });
    expect(r.hasil).toBeNull();
    expect(r.gagal.map((g) => g.penyedia)).toEqual(['groq']);
  });
});

describe('mode JSON penyedia (ADR-080)', () => {
  const asli = { ...process.env };
  const kirim: { url: string; body: Record<string, unknown> }[] = [];
  beforeEach(() => {
    kirim.length = 0;
    for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'SAMBANOVA_API_KEY', 'OPENROUTER_API_KEY', 'NVIDIA_API_KEY', 'DHANA_PENYEDIA']) delete process.env[k];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      kirim.push({ url, body: JSON.parse(String(init.body)) });
      const isi = '{"jenis":"jawaban","teks":"ok"}';
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: isi }] } }], choices: [{ message: { content: isi } }] }), { status: 200 });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...asli };
  });

  it('Gemini: json → responseMimeType application/json', async () => {
    process.env.GEMINI_API_KEY = 'k';
    await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }], { json: true });
    expect((kirim[0]!.body.generationConfig as Record<string, unknown>).responseMimeType).toBe('application/json');
  });

  it('Groq: json → response_format json_object; tanpa json tidak dikirim', async () => {
    process.env.GROQ_API_KEY = 'k';
    await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }], { json: true });
    await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }]);
    expect(kirim[0]!.body.response_format).toEqual({ type: 'json_object' });
    expect(kirim[1]!.body.response_format).toBeUndefined();
  });

  it('urutan rantai: Gemini, Groq, Cloudflare, SambaNova, OpenRouter, NVIDIA', () => {
    expect(RANTAI_PENYEDIA.map((p) => p.nama)).toEqual(['gemini', 'groq', 'cloudflare', 'sambanova', 'openrouter', 'nvidia']);
  });

  it('Cloudflare butuh token DAN account id; URL memuat account id', async () => {
    process.env.CLOUDFLARE_API_TOKEN = 'k';
    expect(RANTAI_PENYEDIA.find((p) => p.nama === 'cloudflare')!.tersedia()).toBe(false);
    process.env.CLOUDFLARE_ACCOUNT_ID = 'akun123';
    const r = await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }]);
    expect(r.hasil?.penyedia).toBe('cloudflare');
    expect(kirim[0]!.url).toContain('/accounts/akun123/ai/v1/chat/completions');
  });

  it('penyedia palsu aktif hanya bila DHANA_PENYEDIA=palsu dan bukan produksi', async () => {
    process.env.DHANA_PENYEDIA = 'palsu';
    process.env.GEMINI_API_KEY = 'k';
    const r = await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }], { json: true });
    expect(r.hasil?.penyedia).toBe('palsu');
    expect(kirim).toHaveLength(0);
    (process.env as Record<string, string>).NODE_ENV = 'production';
    const r2 = await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }], { json: true });
    expect(r2.hasil?.penyedia).toBe('gemini');
  });

  const GAMBAR = { mime: 'image/png', data: 'iVBORw0KGgo=' };

  it('gambar (ADR-082) → Gemini: inline_data pada pesan pengguna terakhir', async () => {
    process.env.GEMINI_API_KEY = 'k';
    await tanyaAi('s', [{ peran: 'pengguna', teks: 'baca poster' }], { gambar: GAMBAR });
    const contents = kirim[0]!.body.contents as { parts: Record<string, unknown>[] }[];
    expect(contents.at(-1)!.parts).toEqual([{ text: 'baca poster' }, { inline_data: { mime_type: 'image/png', data: GAMBAR.data } }]);
  });

  it('gambar → OpenAI-compatible: image_url data URL dan model visi (bisa diganti env)', async () => {
    process.env.GROQ_API_KEY = 'k';
    await tanyaAi('s', [{ peran: 'pengguna', teks: 'baca poster' }], { gambar: GAMBAR });
    process.env.GROQ_MODEL_GAMBAR = 'model-visi-lain';
    await tanyaAi('s', [{ peran: 'pengguna', teks: 'baca poster' }], { gambar: GAMBAR });
    const pesan = kirim[0]!.body.messages as { role: string; content: unknown }[];
    expect(pesan.at(-1)!.content).toEqual([
      { type: 'text', text: 'baca poster' },
      { type: 'image_url', image_url: { url: `data:image/png;base64,${GAMBAR.data}` } },
    ]);
    expect(kirim[0]!.body.model).toBe('meta-llama/llama-4-scout-17b-16e-instruct');
    expect(kirim[1]!.body.model).toBe('model-visi-lain');
  });

  it('tanpa gambar, model teks biasa tetap dipakai', async () => {
    process.env.GROQ_API_KEY = 'k';
    process.env.GROQ_MODEL_GAMBAR = 'model-visi-lain';
    await tanyaAi('s', [{ peran: 'pengguna', teks: 'halo' }]);
    expect(kirim[0]!.body.model).toBe('openai/gpt-oss-120b');
  });
});
