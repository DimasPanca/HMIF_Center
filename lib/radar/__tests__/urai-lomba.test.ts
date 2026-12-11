import { describe, expect, it } from 'vitest';

import {
  jenisLombaDari,
  judulPengumumanLomba,
  captionDikecualikan,
  kategoriLombaDari,
  lombaDikecualikan,
  rapikanJudulBerita,
  tanggalAkhirRentang,
  tautanAsliBing,
  tenggatDariTeks,
  uraiKartuInfolomba,
} from '../urai-lomba';

const KARTU = `
<div class="event-most-container"><h4 class="event-title"><a href="info-slider-1">Slider</a></h4></div>
<div class="event-container event-past">
  <a href="info-tfest-pkn-stan-2026-2208" class="img-container"></a>
  <div class="description">
    <h4 class="event-title mb-1"><a href="info-tfest-pkn-stan-2026-2208">T-FEST PKN STAN 2026</a></h4>
    <div class="details">
      <div class="target d-flex"><img src="images/user.png" class="event-meta-icon"> SMA / Sederajat, Mahasiswa, Umum </div>
      <div class="biaya d-flex"><img src="images/coin.png" class="event-meta-icon"> Gratis </div>
      <div class="lokasi d-flex"><img src="images/map.png" class="event-meta-icon"> Online &amp; Offline </div>
      <div class="tanggal d-flex mb-1"><img src="images/calendar.png" class="event-meta-icon"> 19 Okt - 15 Nov 2026 </div>
      <div class="penyelenggara"><img src="x.jpeg" alt=""><div><span class="subtitle">Diselenggarakan oleh</span><br>
        <span>CENTURY PKN STAN </span></div></div>
    </div>
  </div>
</div>
<div class="event-container">
  <h4 class="event-title mb-1"><a href="info-tfest-pkn-stan-2026-2208">T-FEST PKN STAN 2026</a></h4>
</div>`;

describe('uraiKartuInfolomba', () => {
  it('mengambil isi kartu, menyatukan kartu ganda, dan melewati slider', () => {
    const k = uraiKartuInfolomba(KARTU);
    expect(k).toHaveLength(1);
    expect(k[0]).toEqual({
      nama: 'T-FEST PKN STAN 2026',
      tautan: 'https://infolomba.id/info-tfest-pkn-stan-2026-2208',
      peserta: 'SMA / Sederajat, Mahasiswa, Umum',
      biaya: 'Gratis',
      lokasi: 'Online & Offline',
      tanggalTeks: '19 Okt - 15 Nov 2026',
      penyelenggara: 'CENTURY PKN STAN',
    });
  });
});

describe('tanggalAkhirRentang', () => {
  it.each([
    ['19 Okt - 15 Nov 2026', '2026-11-15'],
    ['8 - 16 Des 2026', '2026-12-16'],
    ['10 Jul 2026 - 28 Jan 2027', '2027-01-28'],
    ['15 Nov 2026', '2026-11-15'],
    ['31 Feb 2026', null],
    ['segera', null],
  ])('%s → %s', (teks, harap) => expect(tanggalAkhirRentang(teks)).toBe(harap));
});

describe('tenggatDariTeks', () => {
  const hariIni = '2026-11-30';
  it('tanggal setelah kata pendaftaran, rentang dibaca akhirnya', () => {
    expect(tenggatDariTeks('Pendaftaran dibuka 1 - 20 Desember 2026 melalui laman resmi.', hariIni)).toBe(
      '2026-12-20',
    );
    expect(tenggatDariTeks('Batas akhir pengumpulan karya 5 Januari 2027.', hariIni)).toBe('2027-01-05');
  });
  it('mengabaikan tanggal lampau dan tanggal yang jauh dari kata kunci', () => {
    expect(tenggatDariTeks('Pendaftaran ditutup 10 November 2026.', hariIni)).toBeNull();
    expect(tenggatDariTeks('Acara puncak digelar 12 Desember 2026.', hariIni)).toBeNull();
  });
});

describe('judulPengumumanLomba', () => {
  it.each([
    ['Kementerian HAM Buka Lomba Debat Nasional 2026', true],
    ['Pendaftaran Hackathon Mahasiswa Dibuka hingga Desember', true],
    ['Mahasiswa UMPR borong lima penghargaan nasional PENMAFEST 2026', false],
    ['Robotika UAD Raih Juara 1 di Ajang KSTI 2026', false],
    ['Harga cabai naik menjelang Natal', false],
  ])('%s → %s', (judul, harap) => expect(judulPengumumanLomba(judul)).toBe(harap));
});

describe('lombaDikecualikan (pidato, hukum, puisi tidak dimasukkan)', () => {
  it.each([
    'Lomba Baca Puisi Nasional',
    'National English Speech Competition',
    'Lomba Pidato Bahasa Indonesia',
    'Online English Storytelling Competition',
    'National Moot Court Competition',
    'Lomba Debat Hukum Tata Negara',
    'Lomba Cipta Cerpen',
  ])('dikecualikan: %s', (nama) => expect(lombaDikecualikan(nama)).toBe(true));

  it.each([
    'Golden Quill National Essay Competition 2027',
    'Smart Agriculture Innovation Challenge',
    'Lomba Karya Tulis Ilmiah Lingkungan Hidup',
    'Business Plan Competition Futura UNHAS',
    'Olimpiade Kedokteran Nasional',
    'Data Storytelling Competition',
    'Call for Paper Energi Terbarukan',
    'Kompetisi Nasional UNADIC SIX',
  ])('tetap masuk: %s', (nama) => expect(lombaDikecualikan(nama)).toBe(false));

  it('bidang satu topik ikut dinilai; bidang multi-cabang tidak', () => {
    expect(lombaDikecualikan('Lomba Nasional Kampus X', 'Puisi')).toBe(true);
    expect(lombaDikecualikan('Kompetisi Nasional UNADIC SIX', 'Menyanyi, Storytelling, Poster Digital')).toBe(false);
  });
});

describe('captionDikecualikan (sebelum AI)', () => {
  it('judul lomba puisi tanpa cabang lain: dibuang', () =>
    expect(captionDikecualikan('LOMBA CIPTA PUISI NASIONAL BINTANG NASIONAL\n100 karya terbaik diterbitkan')).toBe(true));
  it('acara multi-cabang yang juga punya esai: tetap dibaca', () =>
    expect(captionDikecualikan('Festival Bahasa: lomba baca puisi, esai, dan poster digital')).toBe(false));
  it('lomba lain: tetap dibaca', () => expect(captionDikecualikan('National Essay Competition 2027')).toBe(false));
});

describe('klasifikasi', () => {
  it('jenis dan kategori', () => {
    expect(jenisLombaDari('Turnamen Futsal Antar Kampus')).toBe('NON_AKADEMIK');
    expect(jenisLombaDari('Discovery Christmas National Singing Competition')).toBe('NON_AKADEMIK');
    expect(jenisLombaDari('Data Slayer 4.0 Machine Learning')).toBe('AKADEMIK');
    expect(jenisLombaDari('Smart Campus Hackathon')).toBe('AKADEMIK');
    expect(kategoriLombaDari('APAC Stellar Hackathon')).toBe('Internasional');
    expect(kategoriLombaDari('Lomba Esai Nasional')).toBe('Nasional');
  });
  it('judul berita dan tautan Bing', () => {
    expect(rapikanJudulBerita('Pendaftaran Lomba X Dibuka - ANTARA News')).toBe('Pendaftaran Lomba X Dibuka');
    expect(
      tautanAsliBing('http://www.bing.com/news/apiclick.aspx?ref=FexRss&url=https%3a%2f%2fcontoh.id%2fberita&c=1'),
    ).toBe('https://contoh.id/berita');
    expect(tautanAsliBing('https://contoh.id/a')).toBe('https://contoh.id/a');
  });
});
