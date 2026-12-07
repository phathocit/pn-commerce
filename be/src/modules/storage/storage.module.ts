import { Module } from '@nestjs/common';

import { StorageService } from './storage.service';
import { StorageController } from './storage.controller';
import { PublicMediaController } from './public-media.controller';

@Module({
  providers: [StorageService],

  exports: [StorageService],

  controllers: [StorageController, PublicMediaController],
})
export class StorageModule {}
