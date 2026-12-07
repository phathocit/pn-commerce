import { Module } from '@nestjs/common';
import { ProductController } from './product.controller';
import { ProductService } from './product.service';
import { PublicProductCatalogRateLimitGuard } from './public-product-catalog-rate-limit.guard';

import { PrismaModule } from 'src/infrastructure/database/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ProductController],
  providers: [ProductService, PublicProductCatalogRateLimitGuard],
  exports: [ProductService],
})
export class ProductModule {}
