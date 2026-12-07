import {
  Body,
  Controller,
  Delete,
  Post,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';

import { StorageService } from './storage.service';

import { UploadImageDto } from './dto/upload-image.dto';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { MAX_SIZE } from './constants/storage-folder.enum';

@ApiTags('Storage')
@Controller('storage')
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('ADMIN')
@ApiBearerAuth()
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Post('upload')
  @ApiOperation({
    summary: 'Upload single image to MinIO',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_SIZE,
      },
    }),
  )
  upload(
    @UploadedFile()
    file: Express.Multer.File,

    @Body()
    dto: UploadImageDto,
  ) {
    return this.storageService.uploadImage(file, dto.folder || 'products');
  }

  @Post('upload-multiple')
  @ApiOperation({
    summary: 'Upload multiple images to MinIO',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      limits: {
        fileSize: MAX_SIZE,
      },
    }),
  )
  uploadMultiple(
    @UploadedFiles()
    files: Express.Multer.File[],

    @Body()
    dto: UploadImageDto,
  ) {
    return this.storageService.uploadMultipleImages(
      files,
      dto.folder || 'products',
    );
  }

  @Post('test-upload')
  @ApiOperation({
    summary: 'Upload test image to MinIO',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
        folder: {
          type: 'string',
          description: 'Folder to upload image',
          enum: ['products', 'categories', 'types', 'brands', 'banners', 'posts'],
          example: 'test',
        },
      },
      required: ['file', 'folder'],
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_SIZE,
      },
    }),
  )
  uploadTest(
    @UploadedFile()
    file: Express.Multer.File,

    @Body()
    dto: UploadImageDto,
  ) {
    return this.storageService.uploadImage(file, dto.folder);
  }

  @Delete()
  @ApiOperation({
    summary: 'Delete object',
  })
  removeFile(@Body('key') key: string) {
    return this.storageService.removeObject(key);
  }
}
