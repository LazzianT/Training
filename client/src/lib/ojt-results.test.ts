import { describe, expect, it } from 'vitest';
import { selectActiveMateri } from './ojt-results.js';

describe('selectActiveMateri', () => {
  const materi = [{ materiId: 7 }, { materiId: 12 }];

  it('returns the selected material', () => {
    expect(selectActiveMateri(materi, 12)).toBe(materi[1]);
  });

  it('falls back to the first material when selection is missing or stale', () => {
    expect(selectActiveMateri(materi, null)).toBe(materi[0]);
    expect(selectActiveMateri(materi, 99)).toBe(materi[0]);
  });
});
