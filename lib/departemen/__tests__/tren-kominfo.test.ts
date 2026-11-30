import { describe, expect, it } from 'vitest';

import { topikRamai, topikSensitif, uraiIdeAi, uraiTrenGoogle } from '../kominfo/tren-murni';

const RSS = `<rss><channel><title>Daily Search Trends</title>
<item>
  <title>timnas putri indonesia</title>
  <ht:approx_traffic>500+</ht:approx_traffic>
  <ht:news_item>
    <ht:news_item_title>Timnas Putri Indonesia menang atas Bhutan</ht:news_item_title>
    <ht:news_item_url>https://www.antaranews.com/a</ht:news_item_url>
    <ht:news_item_source>ANTARA</ht:news_item_source>
  </ht:news_item>
</item>
<item>
  <title>alaska</title>
  <ht:approx_traffic>1000+</ht:approx_traffic>
  <ht:news_item>
    <ht:news_item_title>Peringatan Tsunami Dicabut Usai Gempa M 7,5 Guncang Alaska</ht:news_item_title>
    <ht:news_item_url>https://contoh.id/b</ht:news_item_url>
    <ht:news_item_source>Contoh</ht:news_item_source>
  </ht:news_item>
</item>
</channel></rss>`;

describe('uraiTrenGoogle', () => {
  it('judul, lalu lintas, berita, dan penanda sensitif', () => {
    const t = uraiTrenGoogle(RSS);
    expect(t).toHaveLength(2);
    expect(t[0]).toEqual({
      judul: 'timnas putri indonesia',
      lalulintas: '500+',
      berita: [{ judul: 'Timnas Putri Indonesia menang atas Bhutan', tautan: 'https://www.antaranews.com/a', sumber: 'ANTARA' }],
      sensitif: false,
    });
    expect(t[1]!.sensitif).toBe(true);
  });
});

describe('topikRamai', () => {
  const b = (judul: string, sumber: string) => ({ judul, tautan: `https://x.id/${encodeURIComponent(judul)}`, sumber });
  const berita = [
    b('Kebocoran Data Pribadi Nasabah Bank Terungkap', 'A'),
    b('Cara Cek Kebocoran Data Pribadi Anda', 'B'),
    b('Kebocoran Data Pribadi Lagi, Pakar Minta Audit', 'C'),
    b('Gemini 3 Resmi Dirilis Google', 'A'),
    b('Google Rilis Gemini 3 untuk Semua', 'B'),
    b('Harga Cabai Turun', 'A'),
  ];
  it('frasa yang berulang di beberapa media, bigram mewakili unigramnya', () => {
    const t = topikRamai(berita, 8, 3);
    expect(t[0]).toMatchObject({ topik: 'Kebocoran Data', jumlah: 3, media: 3 });
    expect(t.map((x) => x.topik.toLowerCase())).not.toContain('kebocoran');
    expect(t.map((x) => x.topik.toLowerCase())).not.toContain('cabai');
  });
  it('ejaan tampil diambil dari kata utuh, bukan potongan kata lain', () => {
    const t = topikRamai(
      [b('Suasana Ramai di Pameran AI', 'A'), b('AI Baru dari Google', 'B'), b('Startup AI Lokal Tumbuh', 'C')],
      8,
      3,
    );
    expect(t[0]!.topik).toBe('AI');
  });
  it('ambang dua judul menangkap topik yang lebih kecil', () => {
    expect(topikRamai(berita, 8, 2).some((x) => /gemini/i.test(x.topik))).toBe(true);
  });
});

describe('uraiIdeAi', () => {
  const tren = ['Kebocoran Data', 'timnas putri indonesia'];
  it('hanya ide dengan tren dari daftar, format dirapikan, sensitif dibuang', () => {
    const jawaban =
      '```json\n[' +
      '{"judul":"5 Cara Cek Data Kamu Bocor","format":"carousel","sudut":"Panduan praktis.","tren":"kebocoran data"},' +
      '{"judul":"Tren Karangan","format":"REELS","sudut":"x","tren":"Tidak Ada"},' +
      '{"judul":"Analisis Data Timnas Putri","format":"aneh","sudut":"Statistik pertandingan.","tren":"timnas putri indonesia"},' +
      '{"judul":"Korban Kebocoran Data Meninggal","format":"FEED","sudut":"x","tren":"Kebocoran Data"}' +
      ']\n```';
    expect(uraiIdeAi(jawaban, tren)).toEqual([
      { judul: '5 Cara Cek Data Kamu Bocor', format: 'CAROUSEL', sudut: 'Panduan praktis.', tren: 'Kebocoran Data' },
      { judul: 'Analisis Data Timnas Putri', format: 'FEED', sudut: 'Statistik pertandingan.', tren: 'timnas putri indonesia' },
    ]);
  });
  it('jawaban bukan JSON → kosong', () => {
    expect(uraiIdeAi('maaf, saya tidak bisa', tren)).toEqual([]);
  });
});

describe('topikSensitif', () => {
  it.each([
    ['Gempa M 7,5 guncang Alaska', true],
    ['Pemilu 2029 makin dekat', true],
    ['Rilis Gemini 3', false],
  ])('%s → %s', (t, harap) => expect(topikSensitif(t)).toBe(harap));
});
