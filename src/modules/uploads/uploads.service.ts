import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ValidationError } from '../../errors';

const MAX_BYTES = 5 * 1024 * 1024;
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

export function createUploadService(dir: string) {
  return {
    async save(dataUrl: string) {
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(
        dataUrl.trim()
      );
      const ext = match ? EXT[match[1]!] : undefined;
      if (!match || !ext) throw new ValidationError('invalid image');
      const buffer = Buffer.from(match[2]!, 'base64');
      if (!buffer.length || buffer.length > MAX_BYTES) {
        throw new ValidationError('image too large');
      }
      await fs.mkdir(dir, { recursive: true });
      const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
      await fs.writeFile(path.join(dir, name), buffer);
      return { url: '/admin/uploads/' + name };
    }
  };
}
export type UploadService = ReturnType<typeof createUploadService>;
