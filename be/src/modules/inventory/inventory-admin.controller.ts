import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { ROLE } from 'src/common/constants/role.constant';
import { InventoryAdminService } from './inventory-admin.service';

@ApiTags('Admin - Inventory')
@ApiBearerAuth()
@Controller('admin/inventory')
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(ROLE.ADMIN)
export class InventoryAdminController {
  constructor(private readonly inventory: InventoryAdminService) {}

  @Get('balances') balances(@Query() query: { page?: string; limit?: string; q?: string; filter?: string }) { return this.inventory.balances(query); }
  @Get('variants') variants(@Query('q') q?: string) { return this.inventory.variants(q); }
  @Get('movements') movements(@Query() query: { page?: string; limit?: string; q?: string; type?: string }) { return this.inventory.movements(query); }
  @Post('movements') createMovement(@CurrentUser() user: AuthUser, @Body() body: {
    variantId: string; warehouseId: string; type: 'IMPORT' | 'RETURN' | 'SALE' | 'ADJUSTMENT';
    quantity: number; direction?: 'IN' | 'OUT'; note: string;
  }, @Req() request: Request) { return this.inventory.createMovement(user.userId, body, request.ip ?? request.socket.remoteAddress ?? null); }
}
