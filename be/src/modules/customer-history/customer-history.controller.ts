import { Body, Controller, Delete, Get, Query, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { CustomerHistoryMergeDto, CustomerHistorySearchDto, CustomerHistoryViewDto } from './customer-history.dto';
import { CustomerHistoryService } from './customer-history.service';

@ApiTags('Customer - History')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(ROLE.CUSTOMER)
@Controller('customer/history')
export class CustomerHistoryController {
  constructor(private readonly history: CustomerHistoryService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy lịch sử tìm kiếm và sản phẩm đã xem của khách hiện tại' })
  get(@CurrentUser() user: AuthUser) {
    return this.history.get(user.userId);
  }

  @Post('searches')
  @ApiOperation({ summary: 'Ghi nhận từ khóa tìm kiếm' })
  recordSearch(@CurrentUser() user: AuthUser, @Body() dto: CustomerHistorySearchDto) {
    return this.history.recordSearch(user.userId, dto.query);
  }

  @Delete('searches')
  @ApiOperation({ summary: 'Xóa một từ khóa hoặc toàn bộ lịch sử tìm kiếm' })
  removeSearches(@CurrentUser() user: AuthUser, @Query('query') query?: string) {
    return this.history.removeSearches(user.userId, query);
  }

  @Post('views')
  @ApiOperation({ summary: 'Ghi nhận sản phẩm đã xem' })
  recordView(@CurrentUser() user: AuthUser, @Body() dto: CustomerHistoryViewDto) {
    return this.history.recordView(user.userId, dto.productSlug);
  }

  @Delete('views')
  @ApiOperation({ summary: 'Xóa toàn bộ danh sách sản phẩm đã xem' })
  clearViewedProducts(@CurrentUser() user: AuthUser) {
    return this.history.clearViewedProducts(user.userId);
  }

  @Post('merge')
  @ApiOperation({ summary: 'Gộp lịch sử cục bộ vào tài khoản sau khi đăng nhập' })
  merge(@CurrentUser() user: AuthUser, @Body() dto: CustomerHistoryMergeDto) {
    return this.history.merge(user.userId, dto);
  }
}
