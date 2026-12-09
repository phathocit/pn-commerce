import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from 'config/env.config';
import { PrismaModule } from './infrastructure/database/prisma.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { SecurityModule } from './infrastructure/security/security.module';
import { AuthModule } from './modules/auth/auth.module';
import { AuthSessionModule } from './modules/auth/auth-session.module';
import { MailModule } from './modules/mail/mail.module';
import { CategoryModule } from './modules/category/category.module';
import { BrandModule } from './modules/brand/brand.module';
import { ProductTypeModule } from './modules/product-type/product-type.module';
import { ProductModule } from './modules/product/product.module';
import { StorageModule } from './modules/storage/storage.module';
import { CartModule } from './modules/cart/cart.module';
import { SpecificationModule } from './modules/specification/specification.module';
import { OrderModule } from './modules/order/order.module';
import { CustomerAddressModule } from './modules/customer-address/customer-address.module';
import { PostModule } from './modules/post/post.module';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_FILTER } from '@nestjs/core';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ChatModule } from './modules/chat/chat.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { LogisticsIntegrationModule } from './modules/logistics/logistics-integration.module';
import { AdminDashboardModule } from './modules/admin-dashboard/admin-dashboard.module';
import { InventoryAdminModule } from './modules/inventory/inventory-admin.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AdminUsersModule } from './modules/admin-users/admin-users.module';
import { AdminAuditModule } from './modules/admin-audit/admin-audit.module';
import { ProductReviewModule } from './modules/product-review/product-review.module';
import { PromotionsModule } from './modules/promotions/promotions.module';
import { PcBuildModule } from './modules/pc-build/pc-build.module';
import { CustomerHistoryModule } from './modules/customer-history/customer-history.module';
import { CustomerWishlistModule } from './modules/customer-wishlist/customer-wishlist.module';
import { KnowledgeBaseModule } from './modules/knowledge-base/knowledge-base.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),

    PrismaModule,
    RedisModule,
    SecurityModule,

    AuthSessionModule,
    AuthModule,
    MailModule,

    StorageModule,
    CategoryModule,
    ProductTypeModule,
    BrandModule,
    ProductModule,
    CartModule,
    SpecificationModule,
    OrderModule,
    CustomerAddressModule,
    PostModule,
    ChatModule,
    IntegrationsModule,
    LogisticsIntegrationModule,
    AdminDashboardModule,
    InventoryAdminModule,
    NotificationsModule,
    AdminUsersModule,
    AdminAuditModule,
    ProductReviewModule,
    PromotionsModule,
    PcBuildModule,
    CustomerHistoryModule,
    CustomerWishlistModule,
    KnowledgeBaseModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule {}
