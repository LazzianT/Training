import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
vi.mock('../../db/pool.js', () => ({ query: (...args) => query(...args), transaction: vi.fn() }));

describe('getResults weighted scores', () => {
  beforeEach(() => query.mockReset());

  it('adds essay score and maximum weight, marks ungraded essay incomplete', async () => {
    query.mockImplementation(async (statement, bind) => {
      if (typeof statement !== 'string') return { recordset: [] };
      if (statement.includes('training_ojt_test_session')) return { recordset: [
        { peserta_id: 7, materi_id: 3, phase: 'pre', status: 'locked', score: 2, total_score: 7, ungraded_essays: 0, source: 'admin' },
        { peserta_id: 7, materi_id: 3, phase: 'post', status: 'locked', score: 5, total_score: 7, ungraded_essays: 0, source: 'admin' },
      ] };
      if (statement.includes('training_ojt_peserta') && statement.includes('ORDER BY nama_lengkap')) return { recordset: [{ id: 7, kode_peserta: 'OJT-7', nama_lengkap: 'Peserta' }] };
      if (statement.includes('training_ojt_jadwal_materi')) return { recordset: [{ materi_id: 3, tanggal: '2026-12-01', materi_kode: 'M3', materi_nama: 'Materi', urutan: 1 }] };
      return { recordset: [] };
    });
    const { getResults } = await import('./ojt.assessment.repository.js');

    const result = await getResults(4);

    expect(result.byMateri[0].peserta[0].pre).toMatchObject({ state: 'selesai', score: 2, totalScore: 7, percentage: 29, source: 'admin' });
    expect(result.byMateri[0].peserta[0].post).toMatchObject({ state: 'selesai', score: 5, totalScore: 7, percentage: 71 });
    const scoreQuery = query.mock.calls.find(([statement]) => statement.includes('training_ojt_test_session'))[0];
    expect(scoreQuery).toContain('training_ojt_answer_essay');
    expect(scoreQuery).toContain('training_ojt_answer_grade_essay');
  });

  it('keeps an essay phase incomplete until every essay grade exists', async () => {
    query.mockImplementation(async (statement, bind) => {
      if (typeof statement !== 'string') return { recordset: [] };
      if (statement.includes('training_ojt_test_session')) return { recordset: [
        { peserta_id: 7, materi_id: 3, phase: 'pre', status: 'locked', score: 2, total_score: 7, ungraded_essays: 1, source: 'admin' },
      ] };
      if (statement.includes('training_ojt_peserta') && statement.includes('ORDER BY nama_lengkap')) return { recordset: [{ id: 7, kode_peserta: 'OJT-7', nama_lengkap: 'Peserta' }] };
      if (statement.includes('training_ojt_jadwal_materi')) return { recordset: [{ materi_id: 3, tanggal: '2026-12-01', materi_kode: 'M3', materi_nama: 'Materi', urutan: 1 }] };
      return { recordset: [] };
    });
    const { getResults } = await import('./ojt.assessment.repository.js');

    const result = await getResults(4);

    expect(result.byMateri[0].peserta[0].pre).toMatchObject({ state: 'belum_lengkap', score: null, totalScore: 7, percentage: null });
  });
});
