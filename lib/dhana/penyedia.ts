import { penyediaPalsu, palsuAktif } from '@/lib/dhana/penyedia-palsu';

/**
 * Rantai penyedia AI Dhana (ADR-063, diperluas ADR-080): Gemini → Groq → Cloudflare Workers AI →
 * SambaNova → OpenRouter → NVIDIA NIM. Bila satu penyedia gagal (kuota
 * habis/429, galat 5xx, waktu habis, atau jawaban kosong), Dhana otomatis mencoba penyedia
 * berikutnya. Penyedia tanpa kunci dilewati. Semua lewat REST `fetch` (tanpa SDK); kunci hanya di
 * server.
 */

export interface PesanAi {
  peran: 'pengguna' | 'dhana';
  teks: string;
}

export interface HasilAi {
  jawaban: string;
  penyedia: string;
}

export interface GagalAi {
  penyedia: string;
  status: number;
  pesan: string;
}

export interface OpsiTanya {
  /** Minta penyedia membalas JSON murni (ADR-080, amplop agent). */
  json?: boolean;
  /**
   * Gambar (base64, tanpa awalan data:) yang ditempel ke pesan pengguna terakhir (ADR-082, poster
   * lomba). Penyedia tanpa model visi melewatinya.
   */
  gambar?: { mime: string; data: string };
}

export interface Penyedia {
  nama: string;
  tersedia: () => boolean;
  tanya: (sistem: string, pesan: PesanAi[], sinyal: AbortSignal, opsi?: OpsiTanya) => Promise<{ status: number; jawaban: string | null; galat?: string }>;
}

const MAKS_TOKEN = 2048;
const BATAS_WAKTU_MS = 25_000;

const gemini: Penyedia = {
  nama: 'gemini',
  tersedia: () => !!process.env.GEMINI_API_KEY,
  async tanya(sistem, pesan, sinyal, opsi) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistem }] },
        contents: pesan.map((p, i) => ({
          role: p.peran === 'pengguna' ? 'user' : 'model',
          parts: [
            { text: p.teks },
            ...(opsi?.gambar && i === pesan.length - 1 ? [{ inline_data: { mime_type: opsi.gambar.mime, data: opsi.gambar.data } }] : []),
          ],
        })),
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: MAKS_TOKEN,
          thinkingConfig: { thinkingBudget: 0 },
          ...(opsi?.json ? { responseMimeType: 'application/json' } : {}),
        },
      }),
      cache: 'no-store',
      signal: sinyal,
    });
    const d = (await r.json().catch(() => ({}))) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      error?: { message?: string };
    };
    const jawaban = d.candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('').trim() || null;
    return { status: r.status, jawaban: r.ok ? jawaban : null, galat: d.error?.message ?? d.candidates?.[0]?.finishReason };
  },
};

interface OpsiKompatibel {
  header?: () => Record<string, string>;
  /** Penyedia menerima `response_format: json_object`. Bila tidak, JSON dijaga lewat instruksi + `uraiAmplop`. */
  dukungJson?: boolean;
  /** Variabel env lain yang wajib ada selain kunci (mis. account id Cloudflare). */
  envLain?: string[];
  /** Model visi bawaan untuk permintaan bergambar (ADR-082); env `<envModel>_GAMBAR` menggantinya. Tanpa ini penyedia dilewati. */
  modelGambar?: string;
}

/** Penyedia berformat OpenAI chat completions (Groq, Cloudflare, SambaNova, OpenRouter, NVIDIA). */
function kompatibelOpenAi(
  nama: string,
  url: string | (() => string),
  envKunci: string,
  envModel: string,
  modelBawaan: string,
  { header = () => ({}), dukungJson = true, envLain = [], modelGambar }: OpsiKompatibel = {},
): Penyedia {
  return {
    nama,
    tersedia: () => !!process.env[envKunci] && envLain.every((e) => !!process.env[e]),
    async tanya(sistem, pesan, sinyal, opsi) {
      const gambar = opsi?.gambar;
      const model = gambar ? process.env[`${envModel}_GAMBAR`] || modelGambar : process.env[envModel] || modelBawaan;
      if (!model) return { status: 0, jawaban: null, galat: 'tidak mendukung gambar' };
      const r = await fetch(typeof url === 'function' ? url() : url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env[envKunci]}`, ...header() },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: sistem },
            ...pesan.map((p, i) => ({
              role: p.peran === 'pengguna' ? 'user' : 'assistant',
              content:
                gambar && i === pesan.length - 1
                  ? [
                      { type: 'text', text: p.teks },
                      { type: 'image_url', image_url: { url: `data:${gambar.mime};base64,${gambar.data}` } },
                    ]
                  : p.teks,
            })),
          ],
          temperature: 0.3,
          max_tokens: MAKS_TOKEN,
          ...(opsi?.json && dukungJson ? { response_format: { type: 'json_object' } } : {}),
        }),
        cache: 'no-store',
        signal: sinyal,
      });
      const d = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
      const jawaban = d.choices?.[0]?.message?.content?.trim() || null;
      return { status: r.status, jawaban: r.ok ? jawaban : null, galat: d.error?.message };
    },
  };
}

const groq = kompatibelOpenAi('groq', 'https://api.groq.com/openai/v1/chat/completions', 'GROQ_API_KEY', 'GROQ_MODEL', 'openai/gpt-oss-120b', {
  modelGambar: 'meta-llama/llama-4-scout-17b-16e-instruct',
});

const openRouter = kompatibelOpenAi(
  'openrouter',
  'https://openrouter.ai/api/v1/chat/completions',
  'OPENROUTER_API_KEY',
  'OPENROUTER_MODEL',
  'openai/gpt-4o-mini',
  {
    header: () => ({ 'X-Title': 'HMIF Center', ...(process.env.NEXT_PUBLIC_APP_URL ? { 'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL } : {}) }),
    modelGambar: 'openai/gpt-4o-mini',
  },
);

/** Cloudflare Workers AI: 10.000 neuron/hari gratis, endpoint OpenAI-compatible per akun. */
const cloudflare = kompatibelOpenAi(
  'cloudflare',
  () => `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID ?? '')}/ai/v1/chat/completions`,
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_MODEL',
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  { dukungJson: false, envLain: ['CLOUDFLARE_ACCOUNT_ID'], modelGambar: '@cf/meta/llama-4-scout-17b-16e-instruct' },
);

const sambaNova = kompatibelOpenAi('sambanova', 'https://api.sambanova.ai/v1/chat/completions', 'SAMBANOVA_API_KEY', 'SAMBANOVA_MODEL', 'Meta-Llama-3.3-70B-Instruct', {
  dukungJson: false,
  modelGambar: 'Llama-4-Maverick-17B-128E-Instruct',
});

const nvidia = kompatibelOpenAi('nvidia', 'https://integrate.api.nvidia.com/v1/chat/completions', 'NVIDIA_API_KEY', 'NVIDIA_MODEL', 'meta/llama-3.3-70b-instruct', {
  dukungJson: false,
  modelGambar: 'meta/llama-4-maverick-17b-128e-instruct',
});

export const RANTAI_PENYEDIA: readonly Penyedia[] = [gemini, groq, cloudflare, sambaNova, openRouter, nvidia];

/** Rantai yang berlaku sekarang: penyedia palsu saja bila mode uji aktif (bukan produksi). */
const rantaiAktif = (): readonly Penyedia[] => (palsuAktif() ? [penyediaPalsu] : RANTAI_PENYEDIA);

/**
 * Coba penyedia satu per satu. Hasil pertama yang berhasil dipakai; galat tiap penyedia dicatat
 * (tanpa isi kunci) untuk log. `null` = semua penyedia gagal atau tidak ada yang dikonfigurasi.
 */
export async function tanyaAi(
  sistem: string,
  pesan: PesanAi[],
  { json = false, gambar, rantai = rantaiAktif() }: OpsiTanya & { rantai?: readonly Penyedia[] } = {},
): Promise<{ hasil: HasilAi | null; gagal: GagalAi[] }> {
  const gagal: GagalAi[] = [];
  for (const p of rantai) {
    if (!p.tersedia()) continue;
    try {
      const r = await p.tanya(sistem, pesan, AbortSignal.timeout(BATAS_WAKTU_MS), { json, ...(gambar ? { gambar } : {}) });
      if (r.jawaban) return { hasil: { jawaban: r.jawaban, penyedia: p.nama }, gagal };
      gagal.push({ penyedia: p.nama, status: r.status, pesan: (r.galat ?? 'tanpa jawaban').slice(0, 200) });
    } catch (e) {
      gagal.push({ penyedia: p.nama, status: 0, pesan: e instanceof Error ? e.message.slice(0, 200) : 'galat jaringan' });
    }
  }
  return { hasil: null, gagal };
}

/** Ada minimal satu penyedia yang dikonfigurasi. */
export const adaPenyedia = () => rantaiAktif().some((p) => p.tersedia());
