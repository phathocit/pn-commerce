import { Module } from '@nestjs/common';
import { BrandController } from './brand.controller';
import { BrandService } from './brand.service';

import { PrismaModule } from 'src/infrastructure/database/prisma.module';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@Module({
  imports: [PrismaModule],
  controllers: [BrandController],
  providers: [BrandService, PublicProductCatalogRateLimitGuard],
})
export class BrandModule {}
