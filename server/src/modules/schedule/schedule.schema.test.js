import { describe, expect, it } from 'vitest';
import { scheduleBody, scheduleDateBody } from './schedule.schema.js';

describe('annual schedule validation', () => {
  it('validates the day and selected month', () => {
    expect(scheduleDateBody.safeParse({ bulan: 2, jenis: 'plan', tanggal: '2028-02-29' }).success).toBe(true);
    expect(scheduleDateBody.safeParse({ bulan: 2, jenis: 'actual', tanggal: null }).success).toBe(true);
    expect(scheduleDateBody.safeParse({ bulan: 2, jenis: 'plan', tanggal: '2026-02-29' }).success).toBe(false);
    expect(scheduleDateBody.safeParse({ bulan: 2, jenis: 'plan', tanggal: '2026-03-01' }).success).toBe(false);
  });
  it('accepts a title and distinct planned months', () => {
    expect(scheduleBody.safeParse({ tahun: 2026, nama: 'Safety', bulan: [1, 12] }).success).toBe(true);
  });
  it('accepts a new row without selected months', () => {
    expect(scheduleBody.safeParse({ tahun: 2026, nama: 'Safety', bulan: [] }).success).toBe(true);
  });
  it('rejects empty titles, duplicate months, and invalid months', () => {
    for (const input of [
      { tahun: 2026, nama: '', bulan: [1] },
      { tahun: 2026, nama: 'Safety', bulan: [1, 1] },
      { tahun: 2026, nama: 'Safety', bulan: [13] },
    ]) expect(scheduleBody.safeParse(input).success).toBe(false);
  });
});
