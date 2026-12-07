import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { UpsertCustomerWishlistDto } from './customer-wishlist.dto';
import { CustomerWishlistService } from './customer-wishlist.service';

@ApiTags('Customer - Wishlist')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(ROLE.CUSTOMER)
@Controller('customer/wishlist')
export class CustomerWishlistController {
  constructor(private readonly wishlist: CustomerWishlistService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy danh sách yêu thích của khách hiện tại' })
  get(@CurrentUser() user: AuthUser) {
    return this.wishlist.get(user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Thêm hoặc cập nhật phiên bản sản phẩm yêu thích' })
  upsert(@CurrentUser() user: AuthUser, @Body() dto: UpsertCustomerWishlistDto) {
    return this.wishlist.upsert(user.userId, dto.productId, dto.variantId);
  }

  @Delete(':productId')
  @ApiOperation({ summary: 'Bỏ sản phẩm khỏi danh sách yêu thích' })
  remove(@CurrentUser() user: AuthUser, @Param('productId') productId: string) {
    return this.wishlist.remove(user.userId, productId);
  }
}
