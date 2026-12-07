import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { StorageService } from './storage.service';

const PUBLIC_IMAGE_FOLDERS = new Set([
  'products',
  'categories',
  'types',
  'brands',
  'banners',
  'posts',
  'pc-builds',
  'reviews',
]);

@Controller('media')
export class PublicMediaController {
  constructor(private readonly storage: StorageService) {}

  @Get('users/:userId/avatars/:filename')
  async avatar(
    @Param('userId') userId: string,
    @Param('filename') filename: string,
    @Res() response: Response,
  ) {
    if (!this.isImageFilename(filename) || !/^[a-zA-Z0-9_-]+$/.test(userId)) {
      throw new NotFoundException();
    }

    await this.streamPublicImage(`users/${userId}/avatars/${filename}`, response);
  }

  @Get(':folder/:filename')
  async image(
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Res() response: Response,
  ) {
    if (!PUBLIC_IMAGE_FOLDERS.has(folder) || !this.isImageFilename(filename)) {
      throw new NotFoundException();
    }

    await this.streamPublicImage(`${folder}/${filename}`, response);
  }

  private isImageFilename(filename: string): boolean {
    return /^[a-zA-Z0-9._-]+\.webp$/i.test(filename) && !filename.includes('..');
  }

  private async streamPublicImage(objectKey: string, response: Response) {
    if (!(await this.storage.objectExists(objectKey))) {
      throw new NotFoundException();
    }

    const stream = await this.storage.getObjectStream(objectKey);
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  }
}
