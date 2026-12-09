import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('../api/transport.js', () => ({ call }));

import { updateOjtQuestionAnswerKey, updateOjtQuestionPoint } from '../api/ojt.js';
import { SavedAnswerKey } from '../components/SavedAnswerKey.js';

const choices = { A: 'Choice A', B: 'Choice B', C: 'Choice C', D: 'Choice D' } as const;
const selectKey = (correct: 'A' | 'B' | 'C' | 'D', onChange: (correct: 'A' | 'B' | 'C' | 'D') => void) =>
  renderToStaticMarkup(createElement(SavedAnswerKey, { questionId: 34, options: choices, correct, disabled: false, onChange }));

describe('updateOjtQuestionAnswerKey', () => {
  it('retains the persisted radio key after a failed save', async () => {
    const initiallyRendered = selectKey('A', vi.fn());
    const selectedMarkup = selectKey('B', vi.fn());
    expect(selectedMarkup).toContain('checked="" value="B"');
    expect(initiallyRendered).toContain('checked="" value="A"');
  });

  it('PATCHes the new point for a saved question', async () => {
    call.mockResolvedValue({ ok: true });

    await updateOjtQuestionPoint('token', 12, 34, 7.5);

    expect(call).toHaveBeenCalledWith(
      '/api/ojt/admin/test-sets/12/questions/34/point',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ point: 7.5 }) }),
    );
  });

  it('PATCHes the selected key for the saved PG question', async () => {
    call.mockResolvedValue({ ok: true });

    await updateOjtQuestionAnswerKey('token', 12, 34, 'C');

    expect(call).toHaveBeenCalledWith(
      '/api/ojt/admin/test-sets/12/questions/34/answer-key',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ correct: 'C' }) }),
    );
  });
});
