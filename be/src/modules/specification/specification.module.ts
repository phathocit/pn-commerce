import { Module } from '@nestjs/common';
import { SpecificationController } from './specification.controller';
import { SpecificationService } from './specification.service';
import { PrismaModule } from 'src/infrastructure/database/prisma.module';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@Module({
  imports: [PrismaModule],
  controllers: [SpecificationController],
  providers: [SpecificationService, PublicProductCatalogRateLimitGuard],
  exports: [SpecificationService],
})
export class SpecificationModule {}
