import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { OjtBatchDetail, OjtResults } from '@training/contracts';
import { getOjtAttendanceStatus, OjtAttendancePrint, OjtParticipantPrint, OjtResultsPrint, OjtProgressChart } from './OjtBatch.js';

const batch = {
  judul: 'Batch Operator',
  peserta: [{ id: 1, namaLengkap: 'Siti Aminah', kodePeserta: 'OJT-00001' }],
} as OjtBatchDetail;

describe('getOjtAttendanceStatus', () => {
  const peserta = { kodePeserta: 'OJT-00001', namaLengkap: 'Siti Aminah' };

  it('marks participants as hadir or tidak hadir from a matching attendance row', () => {
    const row = { materiId: 1, materiKode: 'M1', materiNama: 'Materi', tanggal: '2026-12-14', hadir: 1, peserta: [{ ...peserta, hadir: true }, { kodePeserta: 'OJT-00002', namaLengkap: 'Budi', hadir: false }] };
    expect(getOjtAttendanceStatus(peserta.kodePeserta, row)).toBe('Hadir');
    expect(getOjtAttendanceStatus('OJT-00002', row)).toBe('Tidak hadir');
  });

  it('marks missing attendance rows and participants as belum dicatat', () => {
    expect(getOjtAttendanceStatus(peserta.kodePeserta, undefined)).toBe('Belum dicatat');
    expect(getOjtAttendanceStatus(peserta.kodePeserta, { materiId: 1, materiKode: 'M1', materiNama: 'Materi', tanggal: '2026-12-14', hadir: 0, peserta: [] })).toBe('Belum dicatat');
  });
});

describe('OjtAttendancePrint', () => {
  it('renders each schedule sheet with presenter, all participants, and attendance states', () => {
    const scheduledBatch = {
      ...batch,
      peserta: [...batch.peserta, { id: 2, namaLengkap: 'Budi Santoso', kodePeserta: 'OJT-00002' }],
      kode: 'OJT-2026-01',
      jadwal: [{ id: 7, materiId: 5, materiKode: 'M-05', materiNama: 'Safety', tanggal: '2026-12-14', jamMulai: '08:00', jamSelesai: '10:00', pengisiNip: '123', pengisiNama: 'Pak Andi', pengisiDepartemen: null }],
    } as OjtBatchDetail;
    const results = { attendanceByMateri: [{ materiId: 5, materiKode: 'M-05', materiNama: 'Safety', tanggal: '2026-12-14', hadir: 1, peserta: [{ kodePeserta: 'OJT-00001', namaLengkap: 'Siti Aminah', hadir: true }] }] } as OjtResults;
    const markup = renderToStaticMarkup(createElement(OjtAttendancePrint, { batch: scheduledBatch, results, selectedJadwalId: 7 }));
    expect(markup).toContain('Safety');
    expect(markup).toContain('14 Des 2026');
    expect(markup).toContain('/logoDocument.png');
    expect(markup).toContain('PP-PD-02/IK-006/FR-001');
    expect(markup).toContain('DAFTAR HADIR');
    expect(markup).toContain('Tgl. OJT');
    expect(markup).toContain('Materi On The Job Training');
    expect(markup).toContain('ojt-document-number');
    expect(markup).toContain('ojt-trainer-name');
    expect(markup).toContain('ojt-material-name');
    expect(markup).not.toContain('<th colSpan="2"');
    expect(markup).toContain('08:00 – 10:00');
    expect(markup).toContain('Pak Andi');
    expect(markup).toContain('Hadir');
    expect(markup).toContain('Belum dicatat');
    expect(markup).toContain('HC &amp; GS');
    expect(markup).toContain('Pak Andi');
    expect(markup).toContain('Mengetahui,');
    expect(markup).not.toContain('14 Des 2026,');
    expect(markup).toContain('ojt-attendance-signatures');
    expect(markup.match(/src="\/signed\.png"/g)).toHaveLength(2);
    expect(markup).toContain('print:h-20');
    expect(markup).not.toContain('OJT-00001</td>');
    expect(markup).not.toContain('OJT-00002</td>');
  });
});

describe('OjtResultsPrint', () => {
  it('shows normalized scores without changing incomplete results', () => {
    const results = {
      byMateri: [{
        materiId: 5,
        materiKode: 'M-05',
        materiNama: 'Safety',
        tanggal: '2026-12-14',
        peserta: [{
          kodePeserta: 'OJT-00001',
          namaLengkap: 'Siti Aminah',
          pre: { state: 'selesai', score: 8, totalScore: 10, percentage: 80 },
          post: { state: 'belum', score: null, totalScore: null, percentage: null },
        }, {
          kodePeserta: 'OJT-00002', namaLengkap: 'Budi',
          pre: { state: 'selesai', score: 6, totalScore: 10, percentage: 60 },
          post: { state: 'belum_lengkap', score: null, totalScore: 10, percentage: null },
        }],
      }],
    } as unknown as OjtResults;
    const markup = renderToStaticMarkup(createElement(OjtResultsPrint, { materi: results.byMateri[0], trainerName: 'Pak Andi', waktu: '08:00 – 10:00' }));

    expect(markup).toContain('Safety');
    expect(markup).toContain('/logoDocument.png');
    expect(markup).toContain('PP-PD-02/IK-006/FR-001');
    expect(markup).toContain('14 Des 2026');
    expect(markup).toContain('Tgl. OJT');
    expect(markup).toContain('Waktu');
    expect(markup).toContain('08:00 – 10:00');
    expect(markup).toContain('Siti Aminah');
    expect(markup).toContain('HC &amp; GS');
    expect(markup).toContain('Pak Andi');
    expect(markup).toContain('ojt-attendance-signatures');
    expect(markup.match(/src="\/signed\.png"/g)).toHaveLength(2);
    expect(markup).toContain('>80</span>');
    expect(markup).toContain('>70</span>');
    expect(markup).not.toContain('disesuaikan dari nilai asli');
    expect(markup).toContain('Belum mengerjakan');
    expect(markup).toContain('Essay belum dinilai');
    expect(markup).toContain('Note: Batas minimal kelulusan adalah 70');
    expect(markup).toContain('Grafik nilai OJT');
    expect(markup).toContain('width:70%');
    expect(markup).not.toContain('width:60%');
    expect(markup).not.toContain('Nilai di bawah 70 ditampilkan sebagai 70');
    expect(markup).toContain('ojt-results-chart');
  });
});

describe('OjtResultsPrint pagination', () => {
  it('limits each chart page to 15 participants', () => {
    const score = { state: 'selesai', score: 8, totalScore: 10 };
    const materi = { materiNama: 'Safety', materiKode: 'S', peserta: Array.from({ length: 16 }, (_, i) => ({ kodePeserta: String(i), namaLengkap: `Peserta ${i}`, pre: score, post: score })) } as unknown as OjtResults['byMateri'][number];
    const markup = renderToStaticMarkup(createElement(OjtResultsPrint, { materi }));
    expect(markup.match(/class="ojt-results-chart"/g)).toHaveLength(2);
    expect(markup.match(/class="ojt-chart-person"/g)).toHaveLength(16);
  });
});

describe('OjtProgressChart', () => {
  it('compares only complete paired scores normalized by each maximum', () => {
    const score = (value: number, max: number) => ({ state: 'selesai', score: value, totalScore: max, percentage: null });
    const materi = { materiNama: 'Safety', peserta: [
      { pre: score(0, 10), post: score(8, 10) },
      { pre: score(6, 10), post: score(9, 20) },
      { pre: score(8, 10), post: { state: 'belum_lengkap' } },
      { pre: score(1, 0), post: score(1, 10) },
    ] } as unknown as OjtResults['byMateri'][number];
    const markup = renderToStaticMarkup(createElement(OjtProgressChart, { materi }));
    expect(markup).toContain('2 peserta lengkap');
    expect(markup).toContain('30%');
    expect(markup).toContain('62,5%');
    expect(markup).toContain('+32,5 poin persentase');
    const empty = renderToStaticMarkup(createElement(OjtProgressChart, { materi: { ...materi, peserta: [] } }));
    expect(empty).toContain('Belum ada data untuk dibandingkan');
  });
});

describe('OjtParticipantPrint', () => {
  it('renders the BMC letterhead and participant list for printing', () => {
    const markup = renderToStaticMarkup(createElement(OjtParticipantPrint, { batch }));
    expect(markup).toContain('/logo.png');
    expect(markup).toContain('Batch Operator');
    expect(markup).toContain('Siti Aminah');
    expect(markup).toContain('OJT-00001');
  });
});
