import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../../config.js';

const MAX_IMAGE_BYTES = config.QUESTION_IMAGE_MAX_BYTES;
const IMAGE_TYPES = {
  'image/png': { extension: '.png', signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  'image/jpeg': { extension: '.jpg', signature: Buffer.from([0xff, 0xd8, 0xff]) },
  'image/gif': { extension: '.gif', signature: Buffer.from('GIF8') },
  'image/webp': { extension: '.webp', signature: Buffer.from('RIFF') },
};

export const parseQuestionImage = (dataUrl) => {
  const match = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl ?? '');
  if (!match) throw new Error('Gambar harus PNG, JPEG, GIF, atau WebP dalam format data URL.');
  const [, mime, encoded] = match;
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded) throw new Error('Data gambar tidak valid.');
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('Ukuran gambar maksimal 2 MB.');
  const { signature } = IMAGE_TYPES[mime];
  if (!bytes.subarray(0, signature.length).equals(signature)) throw new Error('Isi gambar tidak sesuai dengan formatnya.');
  if (mime === 'image/jpeg' && (bytes.length < 4 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9)) throw new Error('Isi gambar tidak sesuai dengan formatnya.');
  if (mime === 'image/gif' && !bytes.subarray(-1).equals(Buffer.from([0x3b]))) throw new Error('Isi gambar tidak sesuai dengan formatnya.');
  if (mime === 'image/webp' && (bytes.length < 12 || bytes.toString('ascii', 8, 12) !== 'WEBP' || bytes.readUInt32LE(4) + 8 !== bytes.length)) throw new Error('Isi gambar tidak sesuai dengan formatnya.');
  return { mime, bytes, extension: IMAGE_TYPES[mime].extension };
};

export const storeQuestionImage = async (dataUrl, root) => {
  const { bytes, extension } = parseQuestionImage(dataUrl);
  await mkdir(root, { recursive: true });
  const filename = `${randomUUID()}${extension}`;
  const filepath = join(root, filename);
  await writeFile(filepath, bytes, { flag: 'wx', mode: 0o600 });
  return {
    filename,
    url: `/api/question-images/${filename}`,
    remove: () => unlink(filepath),
  };
};
