import { Module } from '@nestjs/common';
import { AdminPcBuildController, PcBuildController } from './pc-build.controller';
import { PcBuildService } from './pc-build.service';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';
import { ProductModule } from '../product/product.module';

@Module({ imports: [ProductModule], controllers: [PcBuildController, AdminPcBuildController], providers: [PcBuildService, PublicProductCatalogRateLimitGuard] })
export class PcBuildModule {}
