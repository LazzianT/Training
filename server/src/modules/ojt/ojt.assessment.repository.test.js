import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
vi.mock('../../db/pool.js', () => ({ query: (...args) => query(...args) }));

describe('listQuestions', () => {
  beforeEach(() => query.mockReset());

  it('maps question images for PG and essay, not option images', async () => {
    query.mockResolvedValue({ recordset: [
      { id: 1, type: 'pg', question_no: 1, question_text: 'PG', image_data: '/uploads/pg.png' },
      { id: 2, type: 'essay', question_no: 2, question_text: 'Essay', image_data: 'data:image/png;base64,abc' },
    ] });
    const { listQuestions } = await import('./ojt.assessment.repository.js');

    await expect(listQuestions(76)).resolves.toEqual([
      { id: 1, type: 'pg', number: 1, text: 'PG', image: '/uploads/pg.png' },
      { id: 2, type: 'essay', number: 2, text: 'Essay', image: 'data:image/png;base64,abc' },
    ]);
    expect(query.mock.calls[0][0]).toContain('image_data');
    expect(query.mock.calls[0][0]).not.toContain('option_a_image');
  });

  it('maps missing question images to null', async () => {
    query.mockResolvedValue({ recordset: [
      { id: 3, type: 'pg', question_no: 3, question_text: 'No image', image_data: null },
      { id: 4, type: 'essay', question_no: 4, question_text: 'Legacy row' },
    ] });
    const { listQuestions } = await import('./ojt.assessment.repository.js');

    await expect(listQuestions(76)).resolves.toEqual([
      { id: 3, type: 'pg', number: 3, text: 'No image', image: null },
      { id: 4, type: 'essay', number: 4, text: 'Legacy row', image: null },
    ]);
  });
});
