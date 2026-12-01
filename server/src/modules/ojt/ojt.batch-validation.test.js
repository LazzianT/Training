import { describe, expect, it } from 'vitest';
import { hasOutOfRangeOjtActivity } from './ojt.batch-validation.js';

describe('hasOutOfRangeOjtActivity', () => {
  it('detects scheduled materials and attendance outside a proposed batch period', () => {
    expect(hasOutOfRangeOjtActivity({ tanggalMulai: '2026-05-04', tanggalSelesai: '2026-05-08', dates: ['2026-05-03'] })).toBe(true);
    expect(hasOutOfRangeOjtActivity({ tanggalMulai: '2026-05-04', tanggalSelesai: '2026-05-08', dates: ['2026-05-08'] })).toBe(false);
  });
});
