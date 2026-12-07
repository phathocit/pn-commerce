import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { ROLE } from 'src/common/constants/role.constant';
import { AdminUsersService } from './admin-users.service';

@ApiTags('Admin - Users and customers')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(ROLE.ADMIN)
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get('customers') customers(@Query() query: { page?: string; limit?: string; q?: string; status?: string; fromDate?: string; toDate?: string }) { return this.users.listCustomers(query); }
  @Get('customers/:id') customer(@Param('id') id: string) { return this.users.customerDetail(id); }
  @Get('admins') admins(@Query() query: { page?: string; limit?: string; q?: string; status?: string }) { return this.users.listAdmins(query); }
  @Post('admins') createAdmin(@CurrentUser() user: AuthUser, @Body() body: { fullName?: string; email?: string; phone?: string; password?: string }) {
    return this.users.createAdmin(user.userId, body);
  }
  @Patch(':kind/:id/status') updateStatus(@CurrentUser() user: AuthUser, @Param('kind') kind: string, @Param('id') id: string, @Body() body: { status?: string }) {
    if (kind !== 'customers' && kind !== 'admins') throw new BadRequestException('Loại tài khoản không hợp lệ.');
    return this.users.updateStatus(user.userId, kind, id, body?.status);
  }
}
