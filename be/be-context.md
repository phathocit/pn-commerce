# Backend Architecture Context

This document provides the full context of the Backend (BE) project to help AI assistants understand its structure, stack, and models.

## 1. Tech Stack (package.json)

`json
{
  "dependencies": {
    "@nestjs/common": "^11.0.1",
    "@nestjs/config": "^4.0.4",
    "@nestjs/core": "^11.0.1",
    "@nestjs/jwt": "^11.0.2",
    "@nestjs/platform-express": "^11.0.1",
    "@nestjs/schedule": "^12.0.1",
    "@nestjs/swagger": "^11.4.6",
    "@prisma/adapter-pg": "^7.9.1",
    "@prisma/client": "^7.9.1",
    "argon2": "^0.45.1",
    "compression": "^1.8.1",
    "cookie-parser": "^1.4.7",
    "cron": "^4.4.0",
    "file-type": "^22.0.2",
    "helmet": "^8.3.0",
    "ioredis": "^6.0.0",
    "minio": "^8.0.7",
    "nestjs-zod": "^5.5.0",
    "nodemailer": "^9.0.5",
    "pg": "^8.22.0",
    "prisma": "^7.9.1",
    "reflect-metadata": "^0.2.2",
    "rxjs": "^7.8.1",
    "zod": "^4.4.3"
  },
  "devDependencies": {
    "@eslint/eslintrc": "^3.2.0",
    "@eslint/js": "^9.18.0",
    "@nestjs/cli": "^11.0.0",
    "@nestjs/schematics": "^11.0.0",
    "@nestjs/testing": "^11.0.1",
    "@types/compression": "^1.8.1",
    "@types/cookie-parser": "^1.4.10",
    "@types/express": "^5.0.0",
    "@types/jest": "^30.0.0",
    "@types/multer": "^2.2.0",
    "@types/node": "^24.0.0",
    "@types/nodemailer": "^8.0.1",
    "@types/pg": "^8.20.4",
    "@types/supertest": "^7.0.0",
    "eslint": "^9.18.0",
    "eslint-config-prettier": "^10.0.1",
    "eslint-plugin-prettier": "^5.2.2",
    "globals": "^17.0.0",
    "jest": "^30.0.0",
    "prettier": "^3.4.2",
    "source-map-support": "^0.5.21",
    "supertest": "^7.0.0",
    "ts-jest": "^29.2.5",
    "ts-loader": "^9.5.2",
    "ts-node": "^10.9.2",
    "tsconfig-paths": "^4.2.0",
    "tsx": "^4.23.12",
    "typescript": "^5.7.3",
    "typescript-eslint": "^8.20.0"
  },
  "scripts": {
    "generate:address": "tsx src/common/vn-address/scripts/generate-vietnam-address.ts",
    "build:addresses": "tsx src/common/vn-address/scripts/build-vietnam-addresses.ts",
    "build": "nest build",
    "format": "prettier --write \"src/**/*.ts\" \"test/**/*.ts\"",
    "start": "nest start",
    "start:dev": "nest start --watch",
    "start:debug": "nest start --debug --watch",
    "start:prod": "node dist/main",
    "lint": "eslint \"{src,apps,libs,test}/**/*.ts\" --fix",
    "test": "jest",
    "test:watch": "jest --watch",
    "test:cov": "jest --coverage",
    "test:debug": "node --inspect-brk -r tsconfig-paths/register -r ts-node/register node_modules/.bin/jest --runInBand",
    "test:e2e": "jest --config ./test/jest-e2e.json"
  }
}
`

## 2. Core Entry Points

### src/main.ts
`	ypescript
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { Env } from 'config/env.config';
import { ZodValidationPipe } from 'nestjs-zod';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { setupSwagger } from 'config/swagger.config';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Get ConfigService
  const configService = app.get<ConfigService<Env, true>>(ConfigService);

  const frontendUrl = configService.get('FRONTEND_URL', {
    infer: true,
  });

  const port = configService.get('PORT', {
    infer: true,
  });

  // Request ID
  app.use(requestIdMiddleware);

  // Middleware
  app.use(helmet());
  app.use(compression());
  app.use(cookieParser());

  // CORS
  app.enableCors({
    origin: frontendUrl,
    credentials: true,
  });

  // Prefix
  app.setGlobalPrefix('api/v1');

  // Global Pipes, Filters, Interceptors
  app.useGlobalPipes(new ZodValidationPipe());
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(
    new RequestLoggingInterceptor(),
    new ResponseInterceptor(),
  );

  // Swagger
  setupSwagger(app);

  await app.listen(port);

  const logger = new Logger('Bootstrap');

  logger.log(`Application running on port ${port}`);
  logger.log(`Swagger: http://localhost:${port}/api/v1/docs`);
}

bootstrap().catch((error) => {
  console.error('🔥 ~ bootstrap ~ Error:', error);
  process.exit(1);
});

`

### src/app.module.ts
`	ypescript
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from 'config/env.config';
import { PrismaModule } from './infrastructure/database/prisma.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { SecurityModule } from './infrastructure/security/security.module';
import { AuthModule } from './modules/auth/auth.module';
import { MailModule } from './modules/mail/mail.module';
import { CategoryModule } from './modules/category/category.module';
import { TypeModule } from './modules/type/type.module';
import { SpecificationModule } from './modules/specification/specification.module';
import { ModelModule } from './modules/model/model.module';
import { BrandModule } from './modules/brand/brand.module';
import { ProductModule } from './modules/product/product.module';
import { StorageModule } from './modules/storage/storage.module';
import { OrderModule } from './modules/order/order.module';
import { VietnamAddressModule } from './common/vn-address/vietnam-address.module';
import { ScheduleModule } from '@nestjs/schedule';
import { PaymentModule } from './modules/payment/payment.module';
import { APP_FILTER } from '@nestjs/core';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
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
    StorageModule,

    AuthModule,
    MailModule,
    CategoryModule,
    TypeModule,
    SpecificationModule,

    ModelModule,
    BrandModule,
    ProductModule,
    OrderModule,
    VietnamAddressModule,
    PaymentModule,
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

`

## 3. Database Schema (Prisma)

### prisma/catalog.prisma
`prisma
model Category {
  id String @id @default(cuid())

  name        String
  slug        String       @unique
  description String?
  image       String?      @map("image")
  sortOrder   Int          @default(0) @map("sort_order")
  status      CommonStatus @default(ACTIVE)

  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")
  deletedAt DateTime? @map("deleted_at")

  types Type[]

  @@index([status])
  @@index([sortOrder])
  @@map("categories")
}

model Type {
  id String @id @default(cuid())

  categoryId         String       @map("category_id")
  name               String
  slug               String       @unique
  description        String?
  icon               String?
  sortOrder          Int          @default(0) @map("sort_order")
  trackSpecification Boolean      @default(true) @map("track_specification")
  status             CommonStatus @default(ACTIVE)

  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")
  deletedAt DateTime? @map("deleted_at")

  category            Category             @relation(fields: [categoryId], references: [id])
  products            Product[]
  specificationGroups SpecificationGroup[]

  @@index([categoryId])
  @@index([status])
  @@index([sortOrder])
  @@map("types")
}

model Brand {
  id String @id @default(cuid())

  name        String
  slug        String       @unique
  logo        String?      @map("logo")
  websiteUrl  String?      @map("website_url")
  country     String?
  description String?
  status      CommonStatus @default(ACTIVE)

  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")
  deletedAt DateTime? @map("deleted_at")

  models Model[]

  @@index([status])
  @@map("brands")
}

model Model {
  id String @id @default(cuid())

  brandId     String       @map("brand_id")
  name        String
  slug        String       @unique
  description String?
  status      CommonStatus @default(ACTIVE)

  releasedAt DateTime? @map("released_at")
  createdAt  DateTime  @default(now()) @map("created_at")
  updatedAt  DateTime  @updatedAt @map("updated_at")
  deletedAt  DateTime? @map("deleted_at")

  brand    Brand     @relation(fields: [brandId], references: [id], onDelete: Restrict)
  products Product[]

  @@unique([brandId, name])
  @@index([brandId])
  @@index([status])
  @@map("models")
}

model Product {
  id String @id @default(cuid())

  sku              String   @unique
  name             String
  slug             String   @unique
  shortDescription String?  @map("short_description")
  description      String?
  price            Decimal  @db.Decimal(18, 2)
  comparePrice     Decimal? @map("compare_price") @db.Decimal(18, 2)
  trackSerial      Boolean  @default(false) @map("track_serial")
  warrantyMonths   Int      @default(0) @map("warranty_months")
  isFeatured       Boolean  @default(false) @map("is_featured")
  isHotSale        Boolean  @default(false) @map("is_hotsale")

  seoTitle       String?       @map("seo_title")
  seoDescription String?       @map("seo_description")
  status         ProductStatus @default(DRAFT)

  publishedAt DateTime? @map("published_at")
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")
  deletedAt   DateTime? @map("deleted_at")

  typeId  String  @map("type_id")
  modelId String? @map("model_id")

  type   Type           @relation(fields: [typeId], references: [id])
  model  Model?         @relation(fields: [modelId], references: [id], onDelete: Restrict)
  images ProductImage[]

  inventory      Inventory?
  serials        ProductSerial[]
  stockMovements StockMovement[]
  orderItems     OrderItem[]
  specifications ProductSpecification[]
  wishlists      Wishlist[]

  @@index([typeId])
  @@index([modelId])
  @@index([status])
  @@index([createdAt])
  @@index([typeId, status])
  @@index([typeId, price])
  @@index([status, createdAt])
  @@map("products")
}

model ProductImage {
  id String @id @default(cuid())

  image       String  @map("image")
  alt         String?
  sortOrder   Int     @default(0) @map("sort_order")
  isThumbnail Boolean @default(false) @map("is_thumbnail")

  createdAt DateTime @default(now()) @map("created_at")

  productId String  @map("product_id")
  product   Product @relation(fields: [productId], references: [id], onDelete: Cascade)

  @@index([productId])
  @@index([productId, sortOrder])
  @@map("product_images")
}

`

### prisma/commerce.prisma
`prisma
model Coupon {
  id                    String             @id @default(cuid())
  code                  String             @unique
  name                  String
  description           String?
  discountType          CouponDiscountType @map("discount_type")
  discountValue         Decimal            @map("discount_value") @db.Decimal(18, 2)
  minimumOrderAmount    Decimal?           @map("minimum_order_amount") @db.Decimal(18, 2)
  maximumDiscountAmount Decimal?           @map("maximum_discount_amount") @db.Decimal(18, 2)
  usageLimit            Int?               @map("usage_limit")
  usedCount             Int                @default(0) @map("used_count")
  usageLimitPerUser     Int?               @map("usage_limit_per_user")

  startAt   DateTime     @map("start_at")
  endAt     DateTime     @map("end_at")
  status    CommonStatus @default(ACTIVE)
  createdAt DateTime     @default(now()) @map("created_at")
  updatedAt DateTime     @updatedAt @map("updated_at")

  orders Order[]
  usages CouponUsage[]

  @@index([status])
  @@index([startAt, endAt])
  @@map("coupons")
}

model CouponUsage {
  id     String            @id @default(cuid())
  status CouponUsageStatus @default(USED)

  usedAt     DateTime  @default(now()) @map("used_at")
  releasedAt DateTime? @map("released_at")

  couponId String @map("coupon_id")
  coupon   Coupon @relation(fields: [couponId], references: [id])

  userId String @map("user_id")
  user   User   @relation(fields: [userId], references: [id])

  orderId String @unique @map("order_id")
  order   Order  @relation(fields: [orderId], references: [id])

  @@index([couponId])
  @@index([userId])
  @@index([couponId, userId])
  @@index([status])
  @@map("coupon_usages")
}

model Order {
  id        String      @id @default(cuid())
  orderCode String      @unique @map("order_code")
  status    OrderStatus @default(PENDING)

  receiverName  String @map("receiver_name")
  receiverPhone String @map("receiver_phone")
  receiverEmail String @map("receiver_email")

  shippingProvinceCode String @map("shipping_province_code")
  shippingProvince     String @map("shipping_province")

  shippingWardCode String @map("shipping_ward_code")
  shippingWard     String @map("shipping_ward")

  shippingAddressDetail String @map("shipping_address_detail")
  shippingAddress       String @map("shipping_address")

  note String?

  subtotal       Decimal @db.Decimal(18, 2)
  discountAmount Decimal @default(0) @map("discount_amount") @db.Decimal(18, 2)
  shippingFee    Decimal @default(0) @map("shipping_fee") @db.Decimal(18, 2)
  totalAmount    Decimal @map("total_amount") @db.Decimal(18, 2)

  expiresAt DateTime? @map("expires_at")

  confirmedAt DateTime? @map("confirmed_at")
  completedAt DateTime? @map("completed_at")
  cancelledAt DateTime? @map("cancelled_at")

  cancelReason OrderCancelReason? @map("cancel_reason")
  cancelNote   String?            @map("cancel_note")

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  userId String @map("user_id")
  user   User   @relation(fields: [userId], references: [id])

  couponId String? @map("coupon_id")
  coupon   Coupon? @relation(fields: [couponId], references: [id])

  confirmedById String? @map("confirmed_by_id")
  confirmedBy   User?   @relation("OrderConfirmedBy", fields: [confirmedById], references: [id])

  completedById String? @map("completed_by_id")
  completedBy   User?   @relation("OrderCompletedBy", fields: [completedById], references: [id])

  cancelledById String? @map("cancelled_by_id")
  cancelledBy   User?   @relation("OrderCancelledBy", fields: [cancelledById], references: [id])

  items       OrderItem[]
  payment     Payment?
  couponUsage CouponUsage?

  @@index([userId])
  @@index([couponId])
  @@index([status])
  @@index([createdAt])
  @@index([status, createdAt])
  @@index([expiresAt])
  @@index([shippingProvinceCode])
  @@index([shippingWardCode])
  @@map("orders")
}

model OrderItem {
  id              String   @id @default(cuid())
  productSnapshot Json     @map("product_snapshot")
  quantity        Int
  unitPrice       Decimal  @map("unit_price") @db.Decimal(18, 2)
  subtotal        Decimal  @db.Decimal(18, 2)
  createdAt       DateTime @default(now()) @map("created_at")

  orderId String @map("order_id")
  order   Order  @relation(fields: [orderId], references: [id], onDelete: Cascade)

  productId String  @map("product_id")
  product   Product @relation(fields: [productId], references: [id])

  serials OrderItemSerial[]

  @@index([orderId])
  @@index([productId])
  @@map("order_items")
}

model OrderItemSerial {
  id        String   @id @default(cuid())
  createdAt DateTime @default(now()) @map("created_at")

  orderItemId String    @map("order_item_id")
  orderItem   OrderItem @relation(fields: [orderItemId], references: [id], onDelete: Cascade)

  productSerialId String        @unique @map("product_serial_id")
  productSerial   ProductSerial @relation(fields: [productSerialId], references: [id])

  @@index([orderItemId])
  @@map("order_item_serials")
}

model Payment {
  id              String        @id @default(cuid())
  method          PaymentMethod
  status          PaymentStatus @default(PENDING)
  amount          Decimal       @db.Decimal(18, 2)
  paidAt          DateTime?     @map("paid_at")
  transactionCode String?       @map("transaction_code")
  note            String?
  createdAt       DateTime      @default(now()) @map("created_at")
  updatedAt       DateTime      @updatedAt @map("updated_at")

  orderId String @unique @map("order_id")
  order   Order  @relation(fields: [orderId], references: [id])

  @@index([status])
  @@index([method])
  @@map("payments")
}

model Wishlist {
  id        String   @id @default(cuid())
  createdAt DateTime @default(now()) @map("created_at")

  userId String @map("user_id")
  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)

  productId String  @map("product_id")
  product   Product @relation(fields: [productId], references: [id], onDelete: Cascade)

  @@unique([userId, productId])
  @@index([userId])
  @@index([productId])
  @@map("wishlists")
}

`

### prisma/content.prisma
`prisma
model Banner {
  id String @id @default(cuid())

  title       String
  description String?
  image       String         @map("image")
  targetUrl   String?        @map("target_url")
  position    BannerPosition
  sortOrder   Int            @default(0) @map("sort_order")
  status      CommonStatus   @default(ACTIVE)

  startAt   DateTime? @map("start_at")
  endAt     DateTime? @map("end_at")
  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")

  @@index([status])
  @@index([position, status])
  @@index([position, sortOrder])
  @@map("banners")
}

`

### prisma/enum.prisma
`prisma
enum UserStatus {
  ACTIVE
  INACTIVE
  LOCKED
}

enum CommonStatus {
  ACTIVE
  INACTIVE
}

enum ProductStatus {
  DRAFT
  ACTIVE
  INACTIVE
  DISCONTINUED
}

enum EmailDeliveryStatus {
  PENDING
  SENT
  FAILED
}

enum OrderStatus {
  PENDING
  CONFIRMED
  SHIPPING
  COMPLETED
  CANCELLED
}

enum BannerPosition {
  HOME_SLIDER
  CATEGORY_BANNER
}

enum OutboxEventType {
  ORDER_CREATED_CUSTOMER_EMAIL
  ORDER_CREATED_ADMIN_EMAIL
  ORDER_CONFIRMED_EMAIL
  ORDER_CANCELLED_EMAIL
}

enum OutboxAggregateType {
  ORDER
}

enum OutboxStatus {
  PENDING
  QUEUED
  PROCESSED
  FAILED
}

enum PaymentMethod {
  COD
  VNPAY
  MOMO
  BANK_TRANSFER
}

enum PaymentStatus {
  PENDING
  PAID
  FAILED
  REFUNDED
}

enum OrderCancelReason {
  CUSTOMER_CANCELLED
  CUSTOMER_REFUSED
  CUSTOMER_UNREACHABLE
  OUT_OF_STOCK
  DELIVERY_FAILED
  SHIPPER_ERROR
  ADMIN_CANCELLED
  SYSTEM_TIMEOUT
  SYSTEM_ERROR
}

enum SpecificationDataType {
  TEXT
  NUMBER
  BOOLEAN
  SELECT
}

enum ProductSerialStatus {
  IN_STOCK
  RESERVED
  SOLD
  RETURNED
  DAMAGED
}

enum StockReferenceType {
  ORDER
  EXTERNAL_INVENTORY
  MANUAL_ADJUSTMENT
}

enum StockMovementType {
  IMPORT
  SALE
  RETURN
  ADJUSTMENT
  CANCEL
}

enum CouponDiscountType {
  PERCENTAGE
  FIXED
}

enum CouponUsageStatus {
  USED
  RELEASED
}

`

### prisma/identity.prisma
`prisma
model Role {
  id String @id @default(cuid())

  roleName    String  @unique @map("role_name")
  description String?

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  users User[]

  @@map("roles")
}

model User {
  id String @id @default(cuid())

  dateOfBirth  DateTime?  @map("date_of_birth")
  fullName     String     @map("full_name")
  email        String     @unique
  phone        String?    @unique
  passwordHash String     @map("password_hash")
  avatar       String?    @map("avatar")
  status       UserStatus @default(ACTIVE)

  lastLoginAt       DateTime? @map("last_login_at")
  passwordChangedAt DateTime? @map("password_changed_at")
  createdAt         DateTime  @default(now()) @map("created_at")
  updatedAt         DateTime  @updatedAt @map("updated_at")
  deletedAt         DateTime? @map("deleted_at")

  roleId          String          @map("role_id")
  role            Role            @relation(fields: [roleId], references: [id])
  stockMovements  StockMovement[]
  couponUsages    CouponUsage[]
  orders          Order[]
  wishlist        Wishlist[]
  confirmedOrders Order[]         @relation("OrderConfirmedBy")
  completedOrders Order[]         @relation("OrderCompletedBy")
  cancelledOrders Order[]         @relation("OrderCancelledBy")
  auditLogs       AuditLog[]

  @@index([roleId])
  @@index([status])
  @@index([createdAt])
  @@map("users")
}

`

### prisma/inventory.prisma
`prisma
model Inventory {
  id               String @id @default(cuid())
  quantity         Int    @default(0)
  reservedQuantity Int    @default(0) @map("reserved_quantity")

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  productId String  @unique @map("product_id")
  product   Product @relation(fields: [productId], references: [id])

  @@map("inventories")
}

model ProductSerial {
  id           String              @id @default(cuid())
  serialNumber String              @unique @map("serial_number")
  status       ProductSerialStatus @default(IN_STOCK)

  importedAt DateTime? @map("imported_at")
  soldAt     DateTime? @map("sold_at")
  createdAt  DateTime  @default(now()) @map("created_at")
  updatedAt  DateTime  @updatedAt @map("updated_at")

  productId       String           @map("product_id")
  product         Product          @relation(fields: [productId], references: [id])
  orderItemSerial OrderItemSerial?

  @@index([productId])
  @@index([productId, status])
  @@map("product_serials")
}

model StockMovement {
  id            String             @id @default(cuid())
  type          StockMovementType
  quantity      Int
  referenceType StockReferenceType @map("reference_type")
  referenceId   String?            @map("reference_id")
  note          String?

  createdAt DateTime @default(now()) @map("created_at")

  productId String  @map("product_id")
  product   Product @relation(fields: [productId], references: [id])

  createdById String? @map("created_by_id")
  createdBy   User?   @relation(fields: [createdById], references: [id])

  @@index([productId])
  @@index([type])
  @@index([referenceType, referenceId])
  @@index([createdById])
  @@index([createdAt])
  @@map("stock_movements")
}

`

### prisma/schema.prisma
`prisma
// This is your Prisma schema file,
// learn more about it in the docs: https://pris.ly/d/prisma-schema

// Get a free hosted Postgres database in seconds: `npx create-db`

generator client {
  provider     = "prisma-client"
  output       = "../generated/prisma"
  moduleFormat = "cjs"
}

datasource db {
  provider = "postgresql"
}

`

### prisma/specification.prisma
`prisma
model SpecificationGroup {
  id        String @id @default(cuid())
  name      String
  sortOrder Int    @default(0) @map("sort_order")

  typeId String @map("type_id")
  type   Type   @relation(fields: [typeId], references: [id])

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  definitions SpecificationDefinition[]

  @@unique([typeId, name])
  @@index([typeId])
  @@index([typeId, sortOrder])
  @@map("specification_groups")
}

model SpecificationDefinition {
  id             String                @id @default(cuid())
  key            String
  label          String
  dataType       SpecificationDataType @map("data_type")
  validationRule Json?                 @map("validation_rule")
  unit           String?
  sortOrder      Int                   @default(0) @map("sort_order")

  isRequired   Boolean @default(false) @map("is_required")
  isFilterable Boolean @default(false) @map("is_filterable")

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  groupId String             @map("group_id")
  group   SpecificationGroup @relation(fields: [groupId], references: [id], onDelete: Restrict)

  options       SpecificationOption[]
  productValues ProductSpecification[]

  @@unique([groupId, key])
  @@index([groupId])
  @@index([groupId, sortOrder])
  @@index([isFilterable])
  @@map("specification_definitions")
}

model SpecificationOption {
  id        String       @id @default(cuid())
  value     String
  label     String
  sortOrder Int          @default(0) @map("sort_order")
  status    CommonStatus @default(ACTIVE)

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  specificationDefinitionId String                  @map("specification_definition_id")
  definition                SpecificationDefinition @relation(fields: [specificationDefinitionId], references: [id], onDelete: Cascade)

  productValues ProductSpecification[]

  @@unique([specificationDefinitionId, value])
  @@index([specificationDefinitionId])
  @@map("specification_options")
}

model ProductSpecification {
  id String @id @default(cuid())

  valueText    String?  @map("value_text")
  valueNumber  Decimal? @map("value_number") @db.Decimal(18, 4)
  valueBoolean Boolean? @map("value_boolean")

  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")

  productId String  @map("product_id")
  product   Product @relation(fields: [productId], references: [id], onDelete: Cascade)

  specificationDefinitionId String                  @map("specification_definition_id")
  definition                SpecificationDefinition @relation(fields: [specificationDefinitionId], references: [id], onDelete: Restrict)

  specificationOptionId String?              @map("specification_option_id")
  selectOption          SpecificationOption? @relation(fields: [specificationOptionId], references: [id], onDelete: Restrict)

  @@unique([productId, specificationDefinitionId])
  @@index([productId])
  @@index([specificationDefinitionId])
  @@index([specificationDefinitionId, valueNumber])
  @@index([specificationDefinitionId, valueBoolean])
  @@index([specificationOptionId])
  @@index([specificationDefinitionId, specificationOptionId])
  @@map("product_specifications")
}

`

### prisma/system.prisma
`prisma
model OutboxEvent {
  id            String              @id @default(cuid())
  eventType     OutboxEventType     @map("event_type")
  aggregateType OutboxAggregateType @map("aggregate_type")
  aggregateId   String              @map("aggregate_id")
  payload       Json
  status        OutboxStatus        @default(PENDING)
  attempts      Int                 @default(0)
  lastError     String?             @map("last_error")
  availableAt   DateTime            @default(now()) @map("available_at")
  createdAt     DateTime            @default(now()) @map("created_at")
  processedAt   DateTime?           @map("processed_at")

  @@index([status, availableAt])
  @@index([aggregateType, aggregateId])
  @@index([createdAt])
  @@map("outbox_events")
}

model EmailDelivery {
  id String @id @default(cuid())

  eventKey  String              @unique @map("event_key")
  orderId   String?             @map("order_id")
  recipient String
  template  String
  status    EmailDeliveryStatus @default(PENDING)
  attempts  Int                 @default(0)

  sentAt    DateTime? @map("sent_at")
  lastError String?   @map("last_error")
  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")

  @@index([orderId])
  @@index([status])
  @@map("email_deliveries")
}

model AuditLog {
  id           String  @id @default(cuid())
  action       String
  resourceType String  @map("resource_type")
  resourceId   String? @map("resource_id")
  before       Json?
  after        Json?
  ip           String?

  createdAt DateTime @default(now()) @map("created_at")

  userId String? @map("user_id")
  user   User?   @relation(fields: [userId], references: [id])

  @@index([userId])
  @@index([resourceType, resourceId])
  @@index([createdAt])
  @@map("audit_logs")
}

`

## 4. Modules Overview

`	ext
Folder PATH listing for volume New Volume
Volume serial number is F2B2-B4CE
D:\WORKSPACE\COMPANY\PNTECH\BE\SRC
|   app.controller.spec.ts
|   app.controller.ts
|   app.module.ts
|   app.service.ts
|   main.ts
|   
+---common
|   +---auth
|   |       auth-user.type.ts
|   |       
|   +---constants
|   |       auth.constant.ts
|   |       error-code.constant.ts
|   |       role.constant.ts
|   |       
|   +---decorators
|   |       current-user.decorator.ts
|   |       roles.decorator.ts
|   |       
|   +---exceptions
|   |   |   app.exception.ts
|   |   |   base.exception.ts
|   |   |   
|   |   \---types
|   |           api-error.type.ts
|   |           
|   +---filters
|   |       global-exception.filter.ts
|   |       
|   +---guards
|   |       access-token.guard.ts
|   |       optional-access-token.guard.ts
|   |       roles.guard.ts
|   |       
|   +---interceptors
|   |       request-logging.interceptor.ts
|   |       response.interceptor.ts
|   |       
|   +---middleware
|   |       request-id.middleware.ts
|   |       
|   +---types
|   |       express.d.ts
|   |       pagination.d.ts
|   |       
|   \---vn-address
|       |   vietnam-address.module.ts
|       |   vietnam-address.service.ts
|       |   
|       +---data
|       |       provinces.json
|       |       vietnam-addresses.json
|       |       wards.json
|       |       
|       +---scripts
|       |       build-vietnam-addresses.ts
|       |       generate-vietnam-address.ts
|       |       
|       \---types
|               vietnam-address.type.ts
|               
+---infrastructure
|   +---database
|   |       prisma.module.ts
|   |       prisma.service.ts
|   |       
|   +---redis
|   |       redis-key.util.ts
|   |       redis-ttl.constant.ts
|   |       redis.module.ts
|   |       redis.service.ts
|   |       
|   \---security
|       |   password.service.ts
|       |   password.util.ts
|       |   security.module.ts
|       |   token.service.ts
|       |   token.util.ts
|       |   
|       \---responses
|               token-payload.schema.ts
|               
\---modules
    +---auth
    |   |   auth.controller.spec.ts
    |   |   auth.controller.ts
    |   |   auth.module.ts
    |   |   auth.service.spec.ts
    |   |   auth.service.ts
    |   |   
    |   +---dto
    |   |       forgot-password.dto.ts
    |   |       login.dto.ts
    |   |       register.dto.ts
    |   |       reset-password.dto.ts
    |   |       update-profile.dto.ts
    |   |       
    |   +---responses
    |   |       auth-profile.response.ts
    |   |       auth-response.ts
    |   |       auth-session.ts
    |   |       
    |   +---service
    |   |       auth-cookie.service.ts
    |   |       
    |   \---types
    |           login-context.type.ts
    |           
    +---brand
    |   |   brand.controller.ts
    |   |   brand.module.ts
    |   |   brand.service.ts
    |   |   
    |   +---dto
    |   |       create-brand.dto.ts
    |   |       query-brand.dto.ts
    |   |       update-brand.dto.ts
    |   |       
    |   \---responses
    |           brand.response.ts
    |           
    +---cart
    |   |   cart.controller.ts
    |   |   cart.module.ts
    |   |   cart.service.ts
    |   |   
    |   +---dto
    |   |       add-cart-item.dto.ts
    |   |       remove-cart-items.dto.ts
    |   |       update-cart-item.dto.ts
    |   |       
    |   +---responses
    |   |       cart-item.response.ts
    |   |       
    |   +---service
    |   |       cart-context.service.ts
    |   |       
    |   \---types
    |           cart-context.type.ts
    |           
    +---category
    |   |   category.controller.ts
    |   |   category.module.ts
    |   |   category.service.ts
    |   |   
    |   +---dto
    |   |       create-category.dto.ts
    |   |       query-category.dto.ts
    |   |       update-category.dto.ts
    |   |       
    |   \---responses
    |           category-filter.response.ts
    |           category.response.ts
    |           
    +---mail
    |       mail.controller.spec.ts
    |       mail.controller.ts
    |       mail.module.ts
    |       mail.service.spec.ts
    |       mail.service.ts
    |       
    +---model
    |   |   model.controller.ts
    |   |   model.module.ts
    |   |   model.service.ts
    |   |   
    |   +---dto
    |   |       create-model.dto.ts
    |   |       query-model.dto.ts
    |   |       update-model.dto.ts
    |   |       
    |   \---responses
    |           model.response.ts
    |           
    +---order
    |   |   order.controller.ts
    |   |   order.module.ts
    |   |   order.service.ts
    |   |   
    |   +---dto
    |   |       admin-order-query.dto.ts
    |   |       cancel-order.dto.ts
    |   |       create-order.dto.ts
    |   |       order-query.dto.ts
    |   |       preview-order.dto.ts
    |   |       
    |   +---mappers
    |   |       order.mapper.ts
    |   |       
    |   +---responses
    |   |       order.response.ts
    |   |       
    |   \---service
    |           order-expiration.service.ts
    |           
    +---payment
    |   |   payment.controller.ts
    |   |   payment.module.ts
    |   |   payment.service.ts
    |   |   
    |   +---gateway
    |   |   \---vnpay
    |   \---schema
    |           payment.response.ts
    |           
    +---product
    |   |   product.controller.ts
    |   |   product.module.ts
    |   |   product.service.ts
    |   |   
    |   +---dto
    |   |       create-product.dto.ts
    |   |       product-specification-filter.dto.ts
    |   |       query-product.dto.ts
    |   |       set-product-specification.dto.ts
    |   |       update-product.dto.ts
    |   |       
    |   \---responses
    |           product-detail.response.ts
    |           product-list.response.ts
    |           product-spec-form.response.ts
    |           product-spec.response.ts
    |           product.response.ts
    |           
    +---specification
    |   |   public-specification.controller.ts
    |   |   specification.controller.ts
    |   |   specification.module.ts
    |   |   specification.service.ts
    |   |   
    |   +---dto
    |   |   +---definition
    |   |   |       create-definition.dto.ts
    |   |   |       query-definition.dto.ts
    |   |   |       update-definition.dto.ts
    |   |   |       
    |   |   +---group
    |   |   |       create-group.dto.ts
    |   |   |       query-group.dto.ts
    |   |   |       update-group.dto.ts
    |   |   |       
    |   |   \---option
    |   |           create-option.dto.ts
    |   |           query-option.dto.ts
    |   |           update-option.dto.ts
    |   |           
    |   \---responses
    |           definition.response.ts
    |           filter.response.ts
    |           group.response.ts
    |           option.response.ts
    |           
    +---storage
    |   |   storage.controller.ts
    |   |   storage.module.ts
    |   |   storage.service.ts
    |   |   
    |   +---constants
    |   |       storage-folder.enum.ts
    |   |       
    |   +---dto
    |   |       upload-image.dto.ts
    |   |       
    |   \---responses
    |           upload-image.response.ts
    |           
    \---type
        |   type.controller.ts
        |   type.module.ts
        |   type.service.ts
        |   
        +---dto
        |       create-type.dto.ts
        |       query-type.dto.ts
        |       update-type.dto.ts
        |       
        \---responses
                type-filter.response.ts
                type.response.ts
                

`

