import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { CouponAdminDto, ProductDiscountCampaignDto, ProductDiscountDto, UpdateCouponAdminDto, UpdateProductDiscountCampaignDto, UpdateProductDiscountDto } from './promotion.dto';
import { PromotionsService } from './promotions.service';

@ApiTags('Admin - Promotions')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(ROLE.ADMIN)
@Controller('admin/promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get('variants')
  @ApiOperation({ summary: 'Tìm phiên bản có thể áp dụng giảm giá' })
  variants(@Query('q') q = '') {
    return this.promotions.findVariants(q);
  }

  @Get('bulk-products')
  @ApiOperation({ summary: 'Tìm sản phẩm và phiên bản để tạo đợt giảm giá hàng loạt' })
  bulkProducts(@Query('categoryId') categoryId: string | undefined, @Query('q') q = '', @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.promotions.findBulkProducts({ categoryId, q, page: Number(page), limit: Number(limit) });
  }

  @Get('bulk-categories')
  @ApiOperation({ summary: 'Danh mục có sản phẩm để tạo đợt giảm giá hàng loạt' })
  bulkCategories() {
    return this.promotions.listBulkCategories();
  }

  @Get('discount-campaigns')
  @ApiOperation({ summary: 'Danh sách các đợt giảm giá hàng loạt' })
  discountCampaigns(@Query('page') page?: string, @Query('limit') limit?: string, @Query('status') status?: string, @Query('q') q?: string) {
    return this.promotions.listDiscountCampaigns({ page: Number(page), limit: Number(limit), status, q });
  }

  @Get('discount-campaigns/:id')
  @ApiOperation({ summary: 'Chi tiết sản phẩm trong một đợt giảm giá hàng loạt' })
  getDiscountCampaign(@Param('id') id: string) {
    return this.promotions.getDiscountCampaign(id);
  }

  @Post('discount-campaigns')
  @ApiOperation({ summary: 'Tạo đợt giảm giá cho nhiều phiên bản trong một giao dịch' })
  createDiscountCampaign(@Body() dto: ProductDiscountCampaignDto, @CurrentUser() user: AuthUser) {
    return this.promotions.createDiscountCampaign(dto, user.userId);
  }

  @Patch('discount-campaigns/:id')
  @ApiOperation({ summary: 'Cập nhật hoặc bật/tắt toàn bộ đợt giảm giá hàng loạt' })
  updateDiscountCampaign(@Param('id') id: string, @Body() dto: UpdateProductDiscountCampaignDto, @CurrentUser() user: AuthUser) {
    return this.promotions.updateDiscountCampaign(id, dto, user.userId);
  }

  @Get('discounts')
  @ApiOperation({ summary: 'Danh sách chương trình giảm giá sản phẩm' })
  discounts(@Query('page') page?: string, @Query('limit') limit?: string, @Query('status') status?: string, @Query('q') q?: string) {
    return this.promotions.listDiscounts({ page: Number(page), limit: Number(limit), status, q });
  }

  @Post('discounts')
  @ApiOperation({ summary: 'Tạo chương trình giảm giá có thời hạn' })
  createDiscount(@Body() dto: ProductDiscountDto, @CurrentUser() user: AuthUser) {
    return this.promotions.createDiscount(dto, user.userId);
  }

  @Patch('discounts/:id')
  @ApiOperation({ summary: 'Cập nhật hoặc ngừng chương trình giảm giá' })
  updateDiscount(@Param('id') id: string, @Body() dto: UpdateProductDiscountDto, @CurrentUser() user: AuthUser) {
    return this.promotions.updateDiscount(id, dto, user.userId);
  }

  @Get('coupons')
  @ApiOperation({ summary: 'Danh sách voucher' })
  coupons(@Query('page') page?: string, @Query('limit') limit?: string, @Query('status') status?: string, @Query('q') q?: string) {
    return this.promotions.listCoupons({ page: Number(page), limit: Number(limit), status, q });
  }

  @Post('coupons')
  @ApiOperation({ summary: 'Tạo voucher' })
  createCoupon(@Body() dto: CouponAdminDto, @CurrentUser() user: AuthUser) {
    return this.promotions.createCoupon(dto, user.userId);
  }

  @Patch('coupons/:id')
  @ApiOperation({ summary: 'Cập nhật hoặc ngừng voucher' })
  updateCoupon(@Param('id') id: string, @Body() dto: UpdateCouponAdminDto, @CurrentUser() user: AuthUser) {
    return this.promotions.updateCoupon(id, dto, user.userId);
  }
}
