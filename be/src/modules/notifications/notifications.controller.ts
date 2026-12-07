import { BadRequestException, Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { NotificationsService } from './notifications.service';

@ApiTags('Admin notifications')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('ADMIN')
@Controller('admin/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.notifications.listForAdmin(user.userId);
  }

  @Get('telegram-settings')
  telegramSettings() {
    return this.notifications.telegramSettings();
  }

  @Patch('telegram-settings')
  updateTelegramSettings(@Body() body: { preferences?: Record<string, unknown> }) {
    const allowed = ['CONSULTATIONS', 'ORDERS', 'PAYMENTS', 'SHIPPING', 'SYSTEM', 'REVIEWS'];
    const preferences = body?.preferences;
    if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences) ||
      Object.entries(preferences).some(([key, value]) => !allowed.includes(key) || typeof value !== 'boolean')) {
      throw new BadRequestException('Cấu hình nhóm thông báo Telegram không hợp lệ.');
    }
    return this.notifications.updateTelegramSettings(preferences as Partial<Record<'CONSULTATIONS' | 'ORDERS' | 'PAYMENTS' | 'SHIPPING' | 'SYSTEM' | 'REVIEWS', boolean>>);
  }

  @Post('telegram-deliveries/retry')
  retryTelegramDeliveries() {
    return this.notifications.retryFailedTelegramDeliveries();
  }

  @Patch(':id/read')
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.notifications.markRead(user.userId, id);
  }

  @Patch('read-all')
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user.userId);
  }
}
