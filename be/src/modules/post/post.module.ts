import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/infrastructure/database/prisma.module';
import { PostController } from './post.controller';
import { PostService } from './post.service';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@Module({ imports: [PrismaModule], controllers: [PostController], providers: [PostService, PublicProductCatalogRateLimitGuard], exports: [PostService] })
export class PostModule {}
