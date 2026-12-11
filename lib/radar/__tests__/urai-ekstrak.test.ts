import { describe, expect, it } from 'vitest';

import { cekPoster, instruksiEkstrak, metaHalaman, POSTER_MAKS_BYTE, rapikanDraf } from '../urai-ekstrak';

const HARI_INI = '2026-12-09';

describe('metaHalaman (ADR-082)', () => {
  it('membaca og:title/description/image, entitas diurai, huruf tebal IG dinormalkan', () => {
    const html = `<html><head>
      <meta property="og:title" content="Info Lomba on Instagram: &quot;&#x1d5d5;&#x1d5fc;&#x1d5ee;&#x1d5ff;&#x1d5f1; UI/UX&quot;">
      <meta content="Deadline 20 Desember 2026 &amp; daftar di bit.ly/x" property="og:description" />
      <meta property="og:image" content="https://scontent.cdninstagram.com/a.jpg?x=1&amp;y=2">
      </head><body><script>var rahasia=1</script><p>Halo lomba</p></body></html>`;
    const m = metaHalaman(html, 'https://www.instagram.com/p/ABC/');
    expect(m.judul).toBe('Info Lomba on Instagram: "Board UI/UX"');
    expect(m.deskripsi).toBe('Deadline 20 Desember 2026 & daftar di bit.ly/x');
    expect(m.gambar).toBe('https://scontent.cdninstagram.com/a.jpg?x=1&y=2');
    expect(m.teks).toContain('Halo lomba');
    expect(m.teks).not.toContain('rahasia');
  });

  it('gambar relatif dijadikan absolut; tanpa og:image → null', () => {
    expect(metaHalaman('<meta property="og:image" content="/poster.png">', 'https://lomba.example/info').gambar).toBe(
      'https://lomba.example/poster.png',
    );
    expect(metaHalaman('<p>x</p>', 'https://a.example/').gambar).toBeNull();
  });
});

describe('rapikanDraf (ADR-082)', () => {
  const opsi = { tautanAsal: 'https://www.instagram.com/p/ABC/', hariIni: HARI_INI };

  it('JSON berpagar ``` diurai; isian dipangkas ke batas skema lomba', () => {
    const d = rapikanDraf(
      '```json\n{"nama":" Lomba UI/UX Nasional ","penyelenggara":"Univ X","bidang":"Desain","kategori":"Nasional","tenggat":"2026-12-20","tenggat_teks":"20 Desember 2026","tautan":"https://bit.ly/daftar","keterangan":"Hadiah Rp10 juta"}\n```',
      opsi,
    );
    expect(d).toEqual({
      nama: 'Lomba UI/UX Nasional',
      penyelenggara: 'Univ X',
      bidang: 'Desain',
      kategori: 'Nasional',
      tenggat: '2026-12-20',
      tenggat_teks: '20 Desember 2026',
      tautan: 'https://bit.ly/daftar',
      keterangan: 'Hadiah Rp10 juta',
      catatan: '',
      // ADR-085: kolom detail kosong bila tidak tertulis; keyakinan bawaan 0.5.
      buka_daftar: '', pelaksanaan: '', pelaksanaan_teks: '', biaya: '', hadiah: '', format: '', lokasi: '',
      sasaran: '', tema: '', tautan_panduan: '', edisi: '', keyakinan: 0.5,
    });
  });

  it('kategori asing → Nasional; tanggal tidak sah → kosong; tautan tidak sah → tautan asal', () => {
    const d = rapikanDraf('{"nama":"Lomba A","kategori":"Galaksi","tenggat":"2026-02-31","tautan":"javascript:alert(1)"}', opsi)!;
    expect(d.kategori).toBe('Nasional');
    expect(d.tenggat).toBe('');
    expect(d.tautan).toBe(opsi.tautanAsal);
  });

  it('tautan ke host internal ditolak; tanpa tautan asal (poster) → kosong', () => {
    const d = rapikanDraf('{"nama":"Lomba B","tautan":"http://127.0.0.1/admin"}', { tautanAsal: '', hariIni: HARI_INI })!;
    expect(d.tautan).toBe('');
  });

  it('bukan JSON, atau tanpa nama → null', () => {
    expect(rapikanDraf('Maaf, saya tidak bisa membaca poster ini.', opsi)).toBeNull();
    expect(rapikanDraf('{"nama":"  "}', opsi)).toBeNull();
  });
});

describe('untukMahasiswa', () => {
  it('false hanya bila AI tegas menyebut mahasiswa tidak boleh ikut', async () => {
    const { untukMahasiswa } = await import('../urai-ekstrak');
    expect(untukMahasiswa('{"nama":"A","mahasiswa":false}')).toBe(false);
    expect(untukMahasiswa('{"nama":"A","mahasiswa":true}')).toBe(true);
    expect(untukMahasiswa('{"nama":"A"}')).toBe(true);
    expect(untukMahasiswa('bukan json')).toBe(true);
  });
});

describe('cekPoster', () => {
  it('menerima JPEG/PNG/WebP sampai 4 MB, menolak selainnya', () => {
    expect(cekPoster({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(cekPoster({ type: 'image/webp', size: POSTER_MAKS_BYTE })).toBeNull();
    expect(cekPoster({ type: 'image/gif', size: 1000 })).toMatch(/JPG, PNG, atau WebP/);
    expect(cekPoster({ type: 'image/png', size: POSTER_MAKS_BYTE + 1 })).toMatch(/4 MB/);
    expect(cekPoster({ type: 'image/png', size: 0 })).toMatch(/kosong/);
  });
});

describe('instruksiEkstrak: lomba untuk umum tidak dibuang', () => {
  it('mahasiswa false hanya bila khusus pelajar sekolah; umum = true', () => {
    const s = instruksiEkstrak(HARI_INI, 'AKADEMIK');
    expect(s).toMatch(/umum.*true/i);
    expect(s).not.toMatch(/umum non-mahasiswa/);
  });
});

describe('instruksiEkstrak', () => {
  it('menyebut tanggal hari ini, jenis lomba, dan penanda mode uji', () => {
    const s = instruksiEkstrak(HARI_INI, 'NON_AKADEMIK');
    expect(s).toContain('EKSTRAK_LOMBA');
    expect(s).toContain(HARI_INI);
    expect(s).toMatch(/non-akademik/i);
  });
});
