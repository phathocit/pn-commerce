import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/infrastructure/database/prisma.module';
import { PromotionsController } from './promotions.controller';
import { PromotionsService } from './promotions.service';

@Module({ imports: [PrismaModule], controllers: [PromotionsController], providers: [PromotionsService] })
export class PromotionsModule {}
