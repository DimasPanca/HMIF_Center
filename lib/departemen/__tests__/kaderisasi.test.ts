import ExcelJS from 'exceljs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db/client', () => ({ db: {} }));
vi.mock('@/lib/storage', () => ({ storage: {} }));

const { uraiRss } = await import('../kaderisasi/isu');
const { uraiLembar } = await import('../kaderisasi/mahasiswa');

describe('uraiRss', () => {
  it('membaca item RSS 2.0 dengan CDATA, entitas, dan tag HTML di deskripsi', () => {
    const xml = `<?xml version="1.0"?><rss><channel><title>Feed</title>
      <item><title><![CDATA[DPR Sahkan RUU &quot;Pendidikan&quot;]]></title>
        <link>https://contoh.id/berita/1</link>
        <pubDate>Mon, 16 Nov 2026 08:00:00 +0700</pubDate>
        <description><![CDATA[<img src="x.jpg"/> Rapat paripurna &amp; mahasiswa…]]></description></item>
      <item><title>Tanpa tautan</title><link>javascript:alert(1)</link></item>
      <item><title>Kedua</title><guid>https://contoh.id/berita/2</guid></item>
    </channel></rss>`;
    const h = uraiRss(xml, 'Contoh');
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({
      judul: 'DPR Sahkan RUU "Pendidikan"',
      tautan: 'https://contoh.id/berita/1',
      sumber: 'Contoh',
      terbit: '2026-11-16T01:00:00.000Z',
      cuplikan: 'Rapat paripurna & mahasiswa…',
    });
    expect(h[1]).toMatchObject({
      judul: 'Kedua',
      tautan: 'https://contoh.id/berita/2',
      terbit: null,
    });
  });
});

function lembar(baris: unknown[][]): ExcelJS.Worksheet {
  const ws = new ExcelJS.Workbook().addWorksheet('Sheet1');
  for (const b of baris) ws.addRow(b);
  return ws;
}

describe('uraiLembar (impor data mahasiswa)', () => {
  it('menemukan baris judul di bawah kop, kolom urutan bebas, NIM angka tanpa desimal', () => {
    const ws = lembar([
      ['DATA MAHASISWA INFORMATIKA'],
      [],
      ['No', 'NIM', 'Nama', 'Tahun Masuk'],
      [1, 3337210001, '  Budi   Santoso ', 2021],
      [2, '3337220002', 'Siti Aminah', '2022'],
    ]);
    expect(uraiLembar(ws)).toEqual({
      baris: [
        {
          nim: '3337210001',
          nama: 'Budi Santoso',
          tahun_masuk: 2021,
          status: 'AKTIF',
          catatan: '',
        },
        { nim: '3337220002', nama: 'Siti Aminah', tahun_masuk: 2022, status: 'AKTIF', catatan: '' },
      ],
      dilewati: [],
    });
  });

  it('menebak tahun masuk dari NIM bila kolomnya tidak ada; melewati NIM salah dan NIM ganda', () => {
    const ws = lembar([
      ['Nama', 'NIM'],
      ['Andi', '3337230003'],
      ['Salah', '33A7'],
      ['Andi Lagi', '3337230003'],
      [null, null],
    ]);
    const h = uraiLembar(ws);
    expect(h.baris).toEqual([
      { nim: '3337230003', nama: 'Andi', tahun_masuk: 2023, status: 'AKTIF', catatan: '' },
    ]);
    expect(h.dilewati.map((d) => d.baris)).toEqual([3, 4]);
  });

  it('melapor bila kolom NIM/Nama tidak ada', () => {
    const h = uraiLembar(
      lembar([
        ['A', 'B'],
        [1, 2],
      ]),
    );
    expect(h.baris).toEqual([]);
    expect(h.dilewati[0]?.alasan).toMatch(/NIM/);
  });
});
