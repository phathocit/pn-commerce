import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/infrastructure/database/prisma.module';
import { InventoryAdminController } from './inventory-admin.controller';
import { InventoryAdminService } from './inventory-admin.service';

@Module({ imports: [PrismaModule], controllers: [InventoryAdminController], providers: [InventoryAdminService] })
export class InventoryAdminModule {}
