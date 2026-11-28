import { describe, expect, it } from 'vitest';

import {
  ambilSumber,
  cariIstilah,
  hostTerlarang,
  htmlKeTeks,
  kunciDuplikat,
  periksaTenggat,
  periksaUrl,
  putuskan,
  sisaHari,
  validasiKlaim,
  type HasilSumber,
} from '../validator';

const HARI_INI = '2026-11-15';
const halaman = (teks: string): HasilSumber => ({ terbuka: true, status: 200, teks });

describe('periksaUrl', () => {
  it('menerima halaman web publik dan membuang fragmen', () => {
    expect(periksaUrl(' https://data-slayer.com/lomba#daftar ')).toEqual({
      url: 'https://data-slayer.com/lomba',
    });
  });

  it.each(['bukan url', 'ftp://contoh.com/a', 'javascript:alert(1)'])(
    'menolak %s sebagai tidak sah',
    (u) => {
      expect(periksaUrl(u)).toMatchObject({ alasan: { kode: 'URL_TIDAK_SAH' } });
    },
  );

  it.each([
    'http://localhost:3000/x',
    'http://127.0.0.1/x',
    'http://10.0.0.5/x',
    'http://192.168.1.1/x',
    'http://172.20.0.1/x',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]/x',
    'http://intranet/x',
    'https://user:pass@contoh.com/x',
    'https://contoh.com:8443/x',
  ])('menolak %s (bukan web publik)', (u) => {
    expect(periksaUrl(u)).toMatchObject({ alasan: { kode: 'URL_TERLARANG' } });
  });

  it('hostTerlarang meloloskan IP publik dan domain biasa', () => {
    expect(hostTerlarang('8.8.8.8')).toBe(false);
    expect(hostTerlarang('wisuda.untirta.ac.id')).toBe(false);
  });
});

describe('htmlKeTeks', () => {
  it('membuang skrip, gaya, tag, dan mengurai entitas', () => {
    const html =
      '<html><style>p{}</style><script>var a="BINUS";</script><p>Kunjungan &amp; diskusi&nbsp;di <b>BCA</b> &#8211; 2025</p></html>';
    expect(htmlKeTeks(html)).toBe('Kunjungan & diskusi di BCA – 2025');
  });
});

describe('cariIstilah', () => {
  const teks =
    'Mahasiswa Sistem Informasi UIN Syarif Hidayatullah Jakarta mengikuti company visit ke Telkomsigma, Serpong, pada 7 Mei 2026.';

  it('menemukan frasa utuh tanpa peduli huruf besar dan tanda baca', () => {
    const h = cariIstilah(teks, 'uin syarif hidayatullah jakarta');
    expect(h.ditemukan).toBe(true);
    expect(h.kutipan).toContain('telkomsigma');
  });

  it('mengabaikan bentuk badan usaha (PT, Tbk, Persero)', () => {
    expect(
      cariIstilah(
        'Kunjungan industri ke Telkom Indonesia berjalan lancar.',
        'PT Telkom Indonesia (Persero) Tbk',
      ).ditemukan,
    ).toBe(true);
  });

  it('menerima kata penting yang berdekatan walau urutannya berbeda', () => {
    expect(
      cariIstilah(
        'Universitas Bunda Mulia, program Bisnis Digital, berkunjung ke Telkomsel.',
        'Bisnis Digital Universitas Bunda Mulia',
      ).ditemukan,
    ).toBe(true);
  });

  it('menolak nama yang tidak tertulis', () => {
    expect(cariIstilah(teks, 'Universitas Sultan Ageng Tirtayasa').ditemukan).toBe(false);
  });

  it('tidak cocok pada potongan kata', () => {
    expect(cariIstilah('Acara di kampus ITERA berlangsung meriah.', 'ITE').ditemukan).toBe(false);
  });

  it('satu kata pendek bukan bukti bila frasa utuhnya tidak ada', () => {
    expect(cariIstilah('Sponsor utama adalah bank swasta.', 'PT BC Tbk').ditemukan).toBe(false);
  });

  it('kata penting yang berjauhan tidak dianggap bukti', () => {
    const jauh = `Universitas Indonesia membuka pendaftaran. ${'kata pengisi '.repeat(20)}Sementara itu Bunda Mulia mengadakan seminar.`;
    expect(cariIstilah(jauh, 'Universitas Bunda Mulia').ditemukan).toBe(false);
  });
});

describe('kunciDuplikat', () => {
  it('menyamakan variasi penulisan nama yang sama', () => {
    expect(kunciDuplikat('PT. Telkomsel Tbk')).toBe(kunciDuplikat('telkomsel'));
    expect(kunciDuplikat('GDP Labs')).not.toBe(kunciDuplikat('GDP Venture'));
  });
});

describe('tenggat', () => {
  it('menghitung selisih hari', () => {
    expect(sisaHari('2026-11-30', HARI_INI)).toBe(15);
    expect(sisaHari('2026-02-30', HARI_INI)).toBeNull();
  });

  it('hari ini masih boleh, kemarin tidak', () => {
    expect(periksaTenggat(HARI_INI, HARI_INI)).toBeNull();
    expect(periksaTenggat('2026-11-14', HARI_INI)).toMatchObject({ kode: 'TENGGAT_LEWAT' });
    expect(periksaTenggat('8 Nov 2026', HARI_INI)).toMatchObject({ kode: 'TENGGAT_TIDAK_SAH' });
  });
});

describe('putuskan', () => {
  const sponsor = {
    sumber: 'https://kampus.ac.id/berita/sponsor',
    istilahWajib: ['Bank Central Asia', 'BINUS University'],
  };

  it('LULUS bila semua istilah wajib tertulis di sumber', () => {
    const h = putuskan(
      sponsor,
      halaman('Acara BINUS University didukung penuh oleh Bank Central Asia.'),
      HARI_INI,
    );
    expect(h.putusan).toBe('LULUS');
    expect(h.bukti.every((b) => b.ditemukan && b.kutipan)).toBe(true);
  });

  it('DITOLAK bila kampus yang diklaim tidak ada di sumber (bukti sponsor wajib)', () => {
    const h = putuskan(sponsor, halaman('Bank Central Asia membuka program magang.'), HARI_INI);
    expect(h.putusan).toBe('DITOLAK');
    expect(h.alasan.map((a) => a.kode)).toEqual(['ISTILAH_TIDAK_DITEMUKAN']);
  });

  it('PERLU_CEK_MANUAL bila sumber diblokir, bukan otomatis lulus atau ditolak', () => {
    const h = putuskan(sponsor, { terbuka: false, status: 403, sebab: 'DIBLOKIR' }, HARI_INI);
    expect(h.putusan).toBe('PERLU_CEK_MANUAL');
  });

  it('DITOLAK tanpa perlu membuka sumber bila tenggat lomba sudah lewat', () => {
    const h = putuskan(
      { sumber: 'https://data-slayer.com/', istilahWajib: ['Data Slayer'], tenggat: '2026-11-08' },
      null,
      HARI_INI,
    );
    expect(h.putusan).toBe('DITOLAK');
    expect(h.alasan[0]?.kode).toBe('TENGGAT_LEWAT');
  });

  it('DITOLAK bila tautan sumber tidak sah', () => {
    expect(
      putuskan({ sumber: 'http://localhost/x', istilahWajib: [] }, null, HARI_INI).putusan,
    ).toBe('DITOLAK');
  });
});

describe('ambilSumber', () => {
  const jawab = (
    status: number,
    isi = '',
    header: Record<string, string> = { 'content-type': 'text/html' },
  ) => new Response(status >= 300 && status < 400 ? null : isi, { status, headers: header });

  it('mengurai HTML menjadi teks', async () => {
    const h = await ambilSumber('https://contoh.com/a', async () =>
      jawab(200, '<p>Halo <b>HMIF</b></p>'),
    );
    expect(h).toEqual({ terbuka: true, status: 200, teks: 'Halo HMIF' });
  });

  it('403 dan halaman tantangan dilaporkan DIBLOKIR', async () => {
    expect(
      await ambilSumber('https://wisuda.untirta.ac.id/x', async () =>
        jawab(403, 'Just a moment...'),
      ),
    ).toMatchObject({
      terbuka: false,
      sebab: 'DIBLOKIR',
    });
  });

  it('mengikuti pengalihan tetapi berhenti bila tujuannya host terlarang', async () => {
    const dipanggil: string[] = [];
    const h = await ambilSumber('https://contoh.com/a', async (u) => {
      dipanggil.push(u);
      return jawab(302, '', { location: 'http://169.254.169.254/latest' });
    });
    expect(h.terbuka).toBe(false);
    expect(dipanggil).toEqual(['https://contoh.com/a']);
  });

  it('berkas bukan halaman (PDF) tidak dianggap terbuka', async () => {
    expect(
      await ambilSumber('https://contoh.com/a.pdf', async () =>
        jawab(200, '%PDF', { 'content-type': 'application/pdf' }),
      ),
    ).toMatchObject({
      sebab: 'BUKAN_HALAMAN',
    });
  });

  it('galat jaringan tidak melempar', async () => {
    const h = await ambilSumber('https://contoh.com/a', async () => {
      throw new Error('ECONNRESET');
    });
    expect(h).toMatchObject({ terbuka: false, sebab: 'GALAT' });
  });

  it('validasiKlaim merangkai ambil lalu putuskan', async () => {
    const h = await validasiKlaim(
      { sumber: 'https://kampus.ac.id/b', istilahWajib: ['GDP Labs'] },
      HARI_INI,
      async () => jawab(200, '<h1>Company visit ke GDP Labs</h1>'),
    );
    expect(h.putusan).toBe('LULUS');
  });
});
