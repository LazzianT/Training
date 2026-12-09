import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseQuestionImage, storeQuestionImage } from './question-image-storage.js';

let root;
afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); root = undefined; });

describe('question image storage', () => {
  it('accepts supported raster data URLs and rejects invalid or oversized input', () => {
    expect(parseQuestionImage('data:image/png;base64,iVBORw0KGgo=')).toMatchObject({ mime: 'image/png' });
    expect(() => parseQuestionImage('data:image/svg+xml;base64,PHN2Zz4=')).toThrow();
    expect(() => parseQuestionImage('data:image/png;base64,%%%')).toThrow();
    expect(() => parseQuestionImage('data:image/png;base64,SGVsbG8=')).toThrow(/formatnya/);
    expect(() => parseQuestionImage(`data:image/png;base64,${Buffer.alloc(2 * 1024 * 1024 + 1).toString('base64')}`)).toThrow(/2 MB/);
  });

  it('stores validated bytes under a generated name and cleans them when save fails', async () => {
    root = await mkdtemp(join(tmpdir(), 'question-image-'));
    const saved = await storeQuestionImage('data:image/png;base64,iVBORw0KGgo=', root);
    expect(saved.url).toMatch(/^\/api\/question-images\/[a-f0-9-]+\.png$/);
    await expect(readFile(join(root, saved.filename))).resolves.toEqual(Buffer.from('iVBORw0KGgo=', 'base64'));
    await saved.remove();
    await expect(readFile(join(root, saved.filename))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
