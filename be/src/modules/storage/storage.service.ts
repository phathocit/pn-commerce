import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from 'config/env.config';
import { Client } from 'minio';
import {
  UploadImageResponse,
  uploadImageResponseSchema,
} from './responses/upload-image.response';
import { randomUUID } from 'crypto';
import { BadRequestAppException } from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { fileTypeFromBuffer } from 'file-type';
import { MAX_SIZE } from './constants/storage-folder.enum';
import sharp from 'sharp';

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly client: Client;
  private readonly bucket: string;

  constructor(private readonly configService: ConfigService<Env, true>) {
    this.bucket = this.configService.get('MINIO_BUCKET', {
      infer: true,
    });

    // MinIO 7.1.3 only calls query-string.stringify; parsing needs a CJS adapter for the patched ESM decoder.
    this.client = new Client({
      endPoint: this.configService.get('MINIO_ENDPOINT', {
        infer: true,
      }),

      port: Number(
        this.configService.get('MINIO_PORT', {
          infer: true,
        }),
      ),

      useSSL: this.configService.get('MINIO_USE_SSL', {
        infer: true,
      }),

      accessKey: this.configService.get('MINIO_ACCESS_KEY', {
        infer: true,
      }),

      secretKey: this.configService.get('MINIO_SECRET_KEY', {
        infer: true,
      }),
    });
  }

  async onModuleInit() {
    let exists: boolean;
    try {
      exists = await this.client.bucketExists(this.bucket);
    } catch (error) {
      const s3Error = error as {
        code?: string;
        message?: string;
        statusCode?: number;
        resource?: string;
        requestid?: string;
      };
      Logger.error(
        `MinIO bucket check failed (bucket=${this.bucket}, code=${s3Error.code ?? 'unknown'}, status=${s3Error.statusCode ?? 'unknown'}, resource=${s3Error.resource ?? 'unknown'}, requestId=${s3Error.requestid ?? 'unknown'}): ${s3Error.message ?? 'unknown error'}`,
        undefined,
        StorageService.name,
      );
      throw error;
    }

    if (!exists) {
      throw new Error(`Configured storage bucket "${this.bucket}" does not exist`);
    }
    Logger.log(
      `Bucket "${this.bucket}" is ready: ${this.configService.get('MINIO_PUBLIC_URL', { infer: true })}`,
      StorageService.name,
    );
  }

  async uploadAvatar(
    userId: string,
    buffer: Buffer,
  ): Promise<{ objectKey: string; publicUrl: string }> {
    const objectKey = `users/${userId}/avatars/${randomUUID()}.webp`;

    try {
      await this.client.putObject(
        this.bucket,
        objectKey,
        buffer,
        buffer.length,
        {
          'Content-Type': 'image/webp',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      );
    } catch {
      throw new BadRequestAppException(ErrorCode.STORAGE_UPLOAD_FAILED);
    }

    return {
      objectKey,
      publicUrl: this.getPublicUrl(objectKey),
    };
  }

  async uploadImage(
    file: Express.Multer.File,
    folder: string,
  ): Promise<UploadImageResponse> {
    if (!file) {
      throw new BadRequestAppException(ErrorCode.STORAGE_FILE_REQUIRED);
    }

    if (file.size > MAX_SIZE) {
      throw new BadRequestAppException(ErrorCode.STORAGE_FILE_TOO_LARGE);
    }

    const detected = await fileTypeFromBuffer(file.buffer);
    if (
      !detected ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(detected.mime)
    ) {
      throw new BadRequestAppException(ErrorCode.STORAGE_INVALID_TYPE);
    }

    let webpBuffer: Buffer;
    try {
      webpBuffer = await sharp(file.buffer, { limitInputPixels: 36_000_000 })
        .rotate()
        .webp({ quality: 88, effort: 4 })
        .toBuffer();
    } catch {
      throw new BadRequestAppException(ErrorCode.STORAGE_INVALID_TYPE);
    }

    const objectKey = `${folder}/${randomUUID()}.webp`;

    try {
      await this.client.putObject(
        this.bucket,
        objectKey,
        webpBuffer,
        webpBuffer.length,
        {
          'Content-Type': 'image/webp',
        },
      );
    } catch {
      throw new BadRequestAppException(ErrorCode.STORAGE_UPLOAD_FAILED);
    }

    const publicUrl = this.getPublicUrl(objectKey);

    return uploadImageResponseSchema.parse({
      objectKey,
      publicUrl,
    });
  }

  async uploadMultipleImages(
    files: Express.Multer.File[],
    folder: string,
  ): Promise<{ objectKey: string; publicUrl: string; originalName: string }[]> {
    if (!files || files.length === 0) {
      throw new BadRequestAppException(ErrorCode.STORAGE_FILE_REQUIRED);
    }

    const results: {
      objectKey: string;
      publicUrl: string;
      originalName: string;
    }[] = [];
    for (const file of files) {
      const res = await this.uploadImage(file, folder);
      results.push({
        objectKey: res.objectKey,
        publicUrl: res.publicUrl,
        originalName: file.originalname,
      });
    }

    return results;
  }

  async removeObject(objectKey: string): Promise<void> {
    try {
      await this.client.removeObject(this.bucket, objectKey);
    } catch {
      throw new BadRequestAppException(ErrorCode.STORAGE_DELETE_FAILED);
    }
  }

  async objectExists(objectKey: string): Promise<boolean> {
    try {
      await this.client.statObject(this.bucket, objectKey);

      return true;
    } catch {
      return false;
    }
  }

  getObjectStream(objectKey: string) {
    return this.client.getObject(this.bucket, objectKey);
  }

  public getPublicUrl(objectKey: string): string {
    if (!objectKey) {
      return '';
    }

    return `${this.configService.get('MINIO_PUBLIC_URL', {
      infer: true,
    })}/${this.bucket}/${objectKey}`;
  }
}
