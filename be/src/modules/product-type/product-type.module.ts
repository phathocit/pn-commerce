import { Module } from '@nestjs/common';
import { ProductTypeController } from './product-type.controller';
import { ProductTypeService } from './product-type.service';

import { PrismaModule } from 'src/infrastructure/database/prisma.module';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@Module({
  imports: [PrismaModule],
  controllers: [ProductTypeController],
  providers: [ProductTypeService, PublicProductCatalogRateLimitGuard]
})
export class ProductTypeModule {}
