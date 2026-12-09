import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
const transaction = vi.fn();
vi.mock('../../db/pool.js', () => ({ query: (...args) => query(...args), transaction: (...args) => transaction(...args) }));

describe('listQuestions', () => {
  beforeEach(() => query.mockReset());

  it('maps question images for PG and essay, not option images', async () => {
    query.mockResolvedValue({ recordset: [
      { id: 1, type: 'pg', question_no: 1, question_text: 'PG', image_data: '/uploads/pg.png', option_a: 'A', option_b: 'B', option_c: 'C', option_d: 'D', correct_answer: 'A', point: 2 },
      { id: 2, type: 'essay', question_no: 2, question_text: 'Essay', image_data: 'data:image/png;base64,abc', point: 5 },
    ] });
    const { listQuestions } = await import('./ojt.assessment.repository.js');

    await expect(listQuestions(76)).resolves.toEqual([
      { id: 1, type: 'pg', number: 1, text: 'PG', image: '/uploads/pg.png', options: { A: 'A', B: 'B', C: 'C', D: 'D' }, correct: 'A', point: 2 },
      { id: 2, type: 'essay', number: 2, text: 'Essay', image: 'data:image/png;base64,abc', point: 5 },
    ]);
    expect(query.mock.calls[0][0]).toContain('image_data');
    expect(query.mock.calls[0][0]).not.toContain('option_a_image');
    expect(query.mock.calls[0][0]).toContain('correct_answer');
  });

  it('includes options and answer key for PG rows only', async () => {
    query.mockResolvedValue({ recordset: [
      { id: 7, type: 'pg', question_no: 1, question_text: 'PG?', option_a: 'A text', option_b: 'B text', option_c: 'C text', option_d: 'D text', correct_answer: 'C', point: 1 },
      { id: 8, type: 'essay', question_no: 2, question_text: 'Essay?', point: 1 },
    ] });
    const { listQuestions } = await import('./ojt.assessment.repository.js');

    await expect(listQuestions(76)).resolves.toEqual([
      { id: 7, type: 'pg', number: 1, text: 'PG?', image: null, options: { A: 'A text', B: 'B text', C: 'C text', D: 'D text' }, correct: 'C', point: 1 },
      { id: 8, type: 'essay', number: 2, text: 'Essay?', image: null, point: 1 },
    ]);
  });

  it('maps missing question images to null', async () => {
    query.mockResolvedValue({ recordset: [
      { id: 3, type: 'pg', question_no: 3, question_text: 'No image', image_data: null, option_a: 'A', option_b: 'B', option_c: 'C', option_d: 'D', correct_answer: 'A', point: 1 },
      { id: 4, type: 'essay', question_no: 4, question_text: 'Legacy row', point: 1 },
    ] });
    const { listQuestions } = await import('./ojt.assessment.repository.js');

    await expect(listQuestions(76)).resolves.toEqual([
      { id: 3, type: 'pg', number: 3, text: 'No image', image: null, options: { A: 'A', B: 'B', C: 'C', D: 'D' }, correct: 'A', point: 1 },
      { id: 4, type: 'essay', number: 4, text: 'Legacy row', image: null, point: 1 },
    ]);
  });
});

describe('updateOjtQuestionPoint', () => {
  beforeEach(() => {
    query.mockReset();
    transaction.mockReset();
  });

  it('updates essay max point without recalculating saved essay grades', async () => {
    const statements = [];
    transaction.mockImplementation(async (callback) => callback(() => ({
      input(name, _type, value) { this[name] = value; return this; },
      async query(statement) { statements.push(statement); return { rowsAffected: [statement.includes('training_ojt_question_pg AS question') ? 0 : 1] }; }
    })));
    const { updateOjtQuestionPoint } = await import('./ojt.assessment.repository.js');

    await expect(updateOjtQuestionPoint(12, 34, 8)).resolves.toBe(true);
    expect(statements).toHaveLength(2);
    expect(statements[1]).toContain('SET max_point = @point');
    expect(statements[1]).not.toContain('training_ojt_answer_grade_essay');
  });

  it('updates PG point and recalculates saved grades transactionally', async () => {
    const statements = [];
    transaction.mockImplementation(async (callback) => callback(() => ({
      input(name, _type, value) { this[name] = value; return this; },
      async query(statement) { statements.push(statement); return { rowsAffected: [1] }; },
    })));
    const { updateOjtQuestionPoint } = await import('./ojt.assessment.repository.js');

    await expect(updateOjtQuestionPoint(12, 34, 4)).resolves.toBe(true);
    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain('SET point = @point');
    expect(statements[1]).toContain('CASE WHEN a.answer = q.correct_answer THEN q.point ELSE 0 END');
  });
});

describe('updateQuestionAnswerKey', () => {
  beforeEach(() => {
    query.mockReset();
    transaction.mockReset();
  });

  it('does not expose the answer key in participant assessment data', async () => {
    query.mockResolvedValue({ recordset: [{ id: 34, question_no: 1, question_text: 'Question', option_a: 'A', option_b: 'B', option_c: 'C', option_d: 'D' }] });
    const { loadAssessment } = await import('./ojt.assessment.repository.js');

    await expect(loadAssessment(12)).resolves.toEqual([
      { id: 34, number: 1, text: 'Question', image: null, optionImages: { A: null, B: null, C: null, D: null }, options: { A: 'A', B: 'B', C: 'C', D: 'D' } },
    ]);
    expect(query.mock.calls[0][0]).not.toContain('correct_answer');
  });

  it('updates the key and recalculates every saved grade in the same transaction', async () => {
    const statements = [];
    transaction.mockImplementation(async (work) => work(() => {
      const params = {};
      return {
        input(name, _type, value) { params[name] = value; return this; },
        async query(statement) {
          statements.push({ statement, params: { ...params } });
          return { rowsAffected: [1] };
        },
      };
    }));
    const { updateQuestionAnswerKey } = await import('./ojt.assessment.repository.js');

    await expect(updateQuestionAnswerKey(12, 34, 'B')).resolves.toBe(true);

    expect(transaction).toHaveBeenCalledOnce();
    expect(statements).toHaveLength(2);
    expect(statements[0].statement).toContain('UPDATE question');
    expect(statements[0].statement).toContain('WITH (UPDLOCK, HOLDLOCK)');
    expect(statements[0].statement).toContain('WHERE question.id = @questionId AND question.test_set_id = @testSetId');
    expect(statements[0].statement).toContain('INSERTED.id');
    expect(statements[0].statement).toContain("testSet.status = 'published'");
    expect(statements[0].statement).toContain("activeSession.status = 'in_progress'");
    expect(statements[1].statement).toContain('training_ojt_test_session');
    expect(statements[1].statement).toContain('training_ojt_answer_pg');
    expect(statements[1].statement).toContain('training_ojt_answer_grade_pg');
    expect(statements[1].statement).toContain('CASE WHEN a.answer = q.correct_answer THEN 1 ELSE 0 END');
    expect(statements[1].statement).toContain('CASE WHEN a.answer = q.correct_answer THEN q.point ELSE 0 END');
    expect(statements[1].statement).toContain('FROM dbo.training_ojt_answer_grade_pg AS grade');
    expect(statements[1].statement).not.toContain('WHEN NOT MATCHED');
    expect(statements[1].statement).toContain('WHERE q.id = @questionId');
    expect(statements[1].statement).toContain('AND q.test_set_id = @testSetId');
    expect(statements[1].statement).toContain('AND session.test_set_id = @testSetId');
    expect(statements[1].params).toMatchObject({ testSetId: 12, questionId: 34 });
  });

  it('returns false without recalculating when question is outside the test set', async () => {
    const statements = [];
    transaction.mockImplementation(async (callback) => callback(() => ({
      input(name, _type, value) { this[name] = value; return this; },
      async query(statement) { statements.push(statement); return { rowsAffected: [0] }; },
    })));
    const { updateQuestionAnswerKey } = await import('./ojt.assessment.repository.js');

    await expect(updateQuestionAnswerKey(12, 34, 'B')).resolves.toBe(false);
    expect(statements).toHaveLength(1);
  });

  it('propagates transaction failure', async () => {
    transaction.mockRejectedValue(new Error('recalculation failed'));
    const { updateQuestionAnswerKey } = await import('./ojt.assessment.repository.js');

    await expect(updateQuestionAnswerKey(12, 34, 'B')).rejects.toThrow('recalculation failed');
  });
});
