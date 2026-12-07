import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { ROLE } from 'src/common/constants/role.constant';
import { UpdateProductReviewVisibilityDto } from './product-review.dto';
import { ProductReviewService } from './product-review.service';

@ApiTags('Admin - Product reviews')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(ROLE.ADMIN)
@Controller('admin/product-reviews')
export class ProductReviewAdminController {
  constructor(private readonly reviews: ProductReviewService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách đánh giá sản phẩm cho Admin' })
  list(@Query() query: { page?: string; limit?: string; q?: string; rating?: string; visibility?: string; fromDate?: string; toDate?: string; reviewId?: string }) {
    return this.reviews.listAdmin(query);
  }

  @Patch(':id/visibility')
  @ApiOperation({ summary: 'Ẩn hoặc khôi phục đánh giá sản phẩm' })
  setVisibility(@Param('id') id: string, @CurrentUser() user: AuthUser, @Body() dto: UpdateProductReviewVisibilityDto) {
    return this.reviews.setVisibility(id, user.userId, dto.isVisible);
  }
}
