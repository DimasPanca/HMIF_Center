import { describe, expect, it } from 'vitest';

import {
  jenisLombaDari,
  judulPengumumanLomba,
  kategoriLombaDari,
  rapikanJudulBerita,
  tanggalAkhirDevpost,
  tanggalAkhirRentang,
  tautanAsliBing,
  tenggatDariTeks,
  uraiDevpost,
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

describe('tanggalAkhirDevpost', () => {
  it.each([
    ['Nov 18 - 30, 2026', '2026-11-30'],
    ['Nov 25, 2026 - Jan 5, 2027', '2027-01-05'],
    ['Dec 1 - Jan 15, 2027', '2027-01-15'],
    ['Dec 5, 2026', '2026-12-05'],
    ['', null],
  ])('%s → %s', (teks, harap) => expect(tanggalAkhirDevpost(teks)).toBe(harap));
});

describe('uraiDevpost', () => {
  it('hanya hackathon online dengan tautan https', () => {
    const h = uraiDevpost({
      hackathons: [
        {
          title: 'Deck the Pixels',
          url: 'https://deck.devpost.com/',
          submission_period_dates: 'Nov 20 - Dec 7, 2026',
          displayed_location: { location: 'Online' },
          organization_name: 'Google',
          themes: [{ name: 'Design' }, { name: 'Machine Learning/AI' }],
          prize_amount: '$<span data-currency-value>10,000</span>',
        },
        {
          title: 'Kampus Luring',
          url: 'https://luring.devpost.com/',
          submission_period_dates: 'Dec 1 - 3, 2026',
          displayed_location: { location: 'Toronto, Canada' },
        },
      ],
    });
    expect(h).toEqual([
      {
        nama: 'Deck the Pixels',
        tautan: 'https://deck.devpost.com/',
        tenggat: '2026-12-07',
        tanggalTeks: 'Nov 20 - Dec 7, 2026',
        penyelenggara: 'Google',
        tema: 'Design, Machine Learning/AI',
        hadiah: '$ 10,000',
      },
    ]);
    expect(uraiDevpost(null)).toEqual([]);
  });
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
