import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SavedQuestionImage } from './SavedQuestionImage.js';

describe('SavedQuestionImage', () => {
  it('renders a thumbnail for a saved question image', () => {
    const html = renderToStaticMarkup(createElement(SavedQuestionImage, { image: '/uploads/question.png', number: 4 }));

    expect(html).toContain('src="/uploads/question.png"');
    expect(html).toContain('alt="Gambar soal ke-4"');
  });

  it('renders nothing when the saved question has no image', () => {
    expect(renderToStaticMarkup(createElement(SavedQuestionImage, { image: null, number: 4 }))).toBe('');
  });
});
