import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScheduleMatrix, SchedulePrintHeader } from './AnnualSchedule.js';

it('prints the schedule header with the creator and export date', () => {
  const markup = renderToStaticMarkup(createElement(SchedulePrintHeader, { creator: 'Admin Contoh', date: '15 Desember 2026', year: 2026 }));
  for (const text of ['PT BRAJA MUKTI CAKRA', 'Desmiar S', 'Admin Contoh', '15 Desember 2026', 'PP - PD - 02 / IK - 002 / FR - 001', 'SCHEDULE PELATIHAN', '2026']) expect(markup).toContain(text);
});

describe('ScheduleMatrix', () => {
  it('shows manual plan and actual dates, not linked event dates', () => {
    const markup = renderToStaticMarkup(createElement(ScheduleMatrix, { schedules: [{ id: 1, tahun: 2026, nama: 'Safety', bulan: [], tanggal: [{ bulan: 1, jenis: 'plan', tanggal: '2026-01-20' }, { bulan: 1, jenis: 'actual', tanggal: '2026-01-21' }], acara: [{ id: 1, judul: 'A', tanggal: '2026-01-13' }] }], onEdit: () => {}, onDelete: () => {} }));
    expect(markup).toContain('aria-label="Plan Safety Jan"');
    expect(markup).toContain('aria-label="Actual Safety Jan"');
    expect(markup).toContain('rowSpan="2"');
    expect(markup).toContain('<td>Plan</td>');
    expect(markup).toContain('<td>Actual</td>');
    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).toContain('>Sen<');
    expect(markup).toContain('>Min<');
    expect(markup).toContain('grid-column-start:4');
    expect(markup).toContain('>20<');
    expect(markup).toContain('>21<');
    expect(markup).not.toContain('2026-01-13');
    expect(markup).not.toContain('<select');
  });
  it('indicates when no plans exist', () => {
    expect(renderToStaticMarkup(createElement(ScheduleMatrix, { schedules: [], onEdit: () => {}, onDelete: () => {} }))).toContain('Belum ada rencana');
  });
});
