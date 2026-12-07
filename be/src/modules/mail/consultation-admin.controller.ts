import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { ConsultationAdminService } from './consultation-admin.service';

@ApiTags('Admin - Consultation requests')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/consultations')
export class ConsultationAdminController {
  constructor(private readonly consultations: ConsultationAdminService) {}

  @Get()
  list(@Query('page') page?: string, @Query('limit') limit?: string, @Query('q') q?: string, @Query('status') status?: string, @Query('serviceSlug') serviceSlug?: string, @Query('dateFrom') dateFrom?: string, @Query('dateTo') dateTo?: string) {
    return this.consultations.list({ page, limit, q, status, serviceSlug, dateFrom, dateTo });
  }

  @Get(':id')
  get(@Param('id') id: string) { return this.consultations.get(id); }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { status?: string; internalNote?: string | null }) {
    return this.consultations.update(id, user.userId, body);
  }

  @Post(':id/retry-email')
  retryEmail(@Param('id') id: string) { return this.consultations.retryEmail(id); }
}
