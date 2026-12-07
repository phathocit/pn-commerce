import sharp from 'sharp';
import { StorageService } from './storage.service';

jest.mock('file-type', () => ({
  fileTypeFromBuffer: jest.fn().mockResolvedValue({ mime: 'image/png', ext: 'png' }),
}));

describe('StorageService', () => {
  it('converts accepted uploads to WebP before storing them', async () => {
    const config = {
      get: (key: string) => ({
        MINIO_BUCKET: 'test-bucket',
        MINIO_ENDPOINT: 'localhost',
        MINIO_PORT: 9000,
        MINIO_USE_SSL: false,
        MINIO_ACCESS_KEY: 'test',
        MINIO_SECRET_KEY: 'test',
        MINIO_PUBLIC_URL: 'http://localhost:9000',
      })[key],
    };
    const service = new StorageService(config as never);
    const putObject = jest.fn().mockResolvedValue('etag');
    Object.defineProperty(service, 'client', { value: { putObject } });
    const source = await sharp({
      create: { width: 3, height: 2, channels: 3, background: { r: 240, g: 80, b: 30 } },
    }).png().toBuffer();

    const result = await service.uploadImage({ buffer: source, size: source.length } as Express.Multer.File, 'products');

    expect(result.objectKey).toMatch(/^products\/.+\.webp$/);
    expect(putObject).toHaveBeenCalledWith('test-bucket', result.objectKey, expect.any(Buffer), expect.any(Number), { 'Content-Type': 'image/webp' });
    const storedBuffer = putObject.mock.calls[0][2] as Buffer;
    expect((await sharp(storedBuffer).metadata()).format).toBe('webp');
  });
});
