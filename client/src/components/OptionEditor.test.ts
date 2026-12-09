import { describe, expect, it } from 'vitest';
import { optionImageFor } from './OptionEditor.js';

describe('optionImageFor', () => {
  it('returns empty when a legacy draft has no option images', () => {
    expect(optionImageFor(undefined, 'A')).toBe('');
  });
});
