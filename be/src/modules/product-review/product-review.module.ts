import { Module } from '@nestjs/common';
import { ProductReviewController } from './product-review.controller';
import { ProductReviewAdminController } from './product-review.admin.controller';
import { ProductReviewService } from './product-review.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { GuestReviewRateLimitGuard } from './guest-review-rate-limit.guard';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@Module({
  imports: [NotificationsModule, StorageModule],
  controllers: [ProductReviewController, ProductReviewAdminController],
  providers: [ProductReviewService, GuestReviewRateLimitGuard, PublicProductCatalogRateLimitGuard],
  exports: [ProductReviewService],
})
export class ProductReviewModule {}
