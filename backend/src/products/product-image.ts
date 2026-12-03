import { BadRequestException } from '@nestjs/common';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { diskStorage } from 'multer';

export const UPLOADS_ROOT = join(process.cwd(), 'uploads');
export const PRODUCT_UPLOADS_DIR = join(UPLOADS_ROOT, 'products');
export const PRODUCT_IMAGE_URL_PREFIX = '/api/uploads/products/';
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;

const MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

export const productImageMulterOptions: MulterOptions = {
  storage: diskStorage({
    destination: (_req, _file, cb) => {
      mkdirSync(PRODUCT_UPLOADS_DIR, { recursive: true });
      cb(null, PRODUCT_UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = MIME_EXT[file.mimetype] ?? '';
      cb(null, `${randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: MAX_PRODUCT_IMAGE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!MIME_EXT[file.mimetype]) {
      cb(
        new BadRequestException(
          'Only JPG, PNG, WebP or GIF images are allowed',
        ),
        false,
      );
      return;
    }
    cb(null, true);
  },
};

export async function removeLocalProductImage(
  imageUrl: string | null | undefined,
): Promise<void> {
  if (!imageUrl || !imageUrl.startsWith(PRODUCT_IMAGE_URL_PREFIX)) return;
  const filename = basename(imageUrl.slice(PRODUCT_IMAGE_URL_PREFIX.length));
  if (!filename) return;
  await unlink(join(PRODUCT_UPLOADS_DIR, filename)).catch(() => undefined);
}
