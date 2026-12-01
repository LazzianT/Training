import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SavedAnswerKey } from './SavedAnswerKey.js';

describe('SavedAnswerKey', () => {
  it('shows all choices and marks only the current answer key', () => {
    const html = renderToStaticMarkup(createElement(SavedAnswerKey, {
      questionId: 34,
      options: { A: 'Choice A', B: 'Choice B', C: 'Choice C', D: 'Choice D' },
      correct: 'C',
      disabled: false,
      onChange: vi.fn(),
    }));

    expect(html).toContain('Choice A');
    expect(html).toContain('Choice B');
    expect(html).toContain('Choice C');
    expect(html).toContain('Choice D');
    expect((html.match(/checked=""/g) ?? []).length).toBe(1);
    expect(html).toMatch(/name="answer-key-34" checked="" value="C"/);
  });
});
