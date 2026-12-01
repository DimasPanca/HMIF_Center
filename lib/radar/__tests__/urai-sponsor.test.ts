import { describe, expect, it } from 'vitest';

import { ekstrakSponsor, kampusDiTeks, perusahaanPenerbit, potongNamaPt } from '../urai-sponsor';

describe('ekstrakSponsor', () => {
  it('perusahaan dekat kata sponsor + kampus lain yang paling sering disebut', () => {
    const teks =
      'Himpunan Mahasiswa Informatika Universitas Gadjah Mada menggelar Hackathon 2026. Acara ini didukung oleh ' +
      'PT Telkom Indonesia (Persero) Tbk dan Google. Peserta dari Universitas Gadjah Mada dan Institut Teknologi ' +
      'Bandung beradu ide.';
    const t = ekstrakSponsor(teks);
    expect(t.map((x) => [x.jenis, x.perusahaan, x.kampus])).toEqual([
      ['SPONSOR', 'PT Telkom Indonesia (Persero) Tbk', 'Universitas Gadjah Mada'],
      ['SPONSOR', 'Google', 'Universitas Gadjah Mada'],
    ]);
    expect(t[0]!.kutipan).toContain('didukung oleh');
  });

  it('company visit', () => {
    const t = ekstrakSponsor(
      'Mahasiswa Teknik Informatika Universitas Brawijaya melakukan company visit ke kantor PT Global Digital Niaga di Jakarta.',
    );
    expect(t).toEqual([
      expect.objectContaining({ jenis: 'COMVIS', perusahaan: 'PT Global Digital Niaga', kampus: 'Universitas Brawijaya' }),
    ]);
  });

  it('kerja sama/MoU bukan bukti sponsor; kampus sendiri dan tanpa kampus tidak dihitung', () => {
    expect(ekstrakSponsor('Universitas Airlangga bekerja sama dengan PT Maju Jaya menandatangani MoU.')).toEqual([]);
    expect(ekstrakSponsor('Acara Untirta disponsori PT Maju Jaya. Universitas Sultan Ageng Tirtayasa bangga.')).toEqual([]);
    expect(ekstrakSponsor('Konser ini disponsori PT Maju Jaya.')).toEqual([]);
  });

  it('merek ambigu tidak terbaca sebagai perusahaan', () => {
    expect(ekstrakSponsor('Universitas Indonesia: Dana kegiatan didukung oleh alumni.')).toEqual([]);
  });

  it('bukti kuat hanya bila perusahaan tepat setelah kata kunci; kalimat berikutnya tidak ikut', () => {
    const t = ekstrakSponsor(
      'Lomba Robotik Universitas Diponegoro disponsori oleh PT Sinar Robotika. Panitia juga memakai layanan Google untuk pendaftaran.',
    );
    expect(t).toEqual([expect.objectContaining({ perusahaan: 'PT Sinar Robotika', kuat: true })]);
    const lemah = ekstrakSponsor(
      'Universitas Diponegoro menggelar lomba yang didukung oleh banyak pihak dari kalangan industri dan alumni yang ' +
        'tersebar di berbagai kota, salah satunya PT Sinar Robotika.',
    );
    expect(lemah).toEqual([expect.objectContaining({ perusahaan: 'PT Sinar Robotika', kuat: false })]);
  });

  it('halaman situs kampus sendiri: kampus dari sumber, tidak perlu disebut di teks', () => {
    const t = ekstrakSponsor('HIMTI COMPANY VISIT 2026 berkunjung ke kantor PT Global Digital Niaga.', 'Universitas Bina Nusantara');
    expect(t).toEqual([
      expect.objectContaining({ jenis: 'COMVIS', perusahaan: 'PT Global Digital Niaga', kampus: 'Universitas Bina Nusantara', kuat: true }),
    ]);
  });

  it('nama yang terpotong judul tidak disimpan setengah kata', () => {
    const t = ekstrakSponsor('Kunjungan Industri Laboratorium SIMBI ke PT Amerta Indah Otsu ... Skip to content', 'Telkom University');
    expect(t.map((x) => x.perusahaan)).toEqual(['PT Amerta Indah']);
  });

  it('footer situs dan "powered by" diabaikan', () => {
    expect(
      ekstrakSponsor(
        'Mahasiswa Universitas Sapta Mandiri belajar di tambang. Redaksi Disclaimer Copyright © 2025 Habar Balangan powered by PT. Habar Balangan Digital',
      ),
    ).toEqual([]);
  });
});

describe('perusahaanPenerbit', () => {
  it.each([
    ['PT Habar Balangan Digital', 'https://www.habarbalangan.com/2026/11/20/x', true],
    ['PT Telkom Indonesia', 'https://www.liputan6.com/tekno/x', false],
    ['Google', 'https://www.jpnn.com/news/x', false],
  ])('%s di %s → %s', (p, url, harap) => expect(perusahaanPenerbit(p, url)).toBe(harap));
});

describe('potongNamaPt', () => {
  it.each([
    ['PT Habar Balangan Digital Home HABARBALANGAN HABAR', 'PT Habar Balangan Digital'],
    ['PT Surya Pratista Hutama dan', 'PT Surya Pratista Hutama'],
    ['PT BANK RAKYAT INDONESIA', 'PT BANK RAKYAT INDONESIA'],
    ['PT Telkom Indonesia (Persero) Tbk', 'PT Telkom Indonesia (Persero) Tbk'],
    ['PT Bank Maybank Indonesia Published', 'PT Bank Maybank Indonesia'],
    ['PT Djarum Kudus Pada', 'PT Djarum Kudus'],
    ['PT Anabatic Technologies Tbk Sebelumnya UMN', 'PT Anabatic Technologies Tbk'],
    ['PT Amerta Indah Otsu...', 'PT Amerta Indah'],
    ['PT Bank', null],
  ])('%s → %s', (mentah, harap) => expect(potongNamaPt(mentah)).toBe(harap));
});

describe('kampusDiTeks', () => {
  it('menggabungkan nama kelebihan kata dari judul ke nama pendeknya', () => {
    expect(
      kampusDiTeks('Universitas Nusa Mandiri Jembatani Mahasiswa. Kata rektor Universitas Nusa Mandiri, acara ini'),
    ).toEqual(['Universitas Nusa Mandiri']);
  });
  it('singkatan kampus dikenali', () => {
    expect(kampusDiTeks('Tim dari ITB dan ITB lagi juara.')).toEqual(['ITB']);
  });
});
