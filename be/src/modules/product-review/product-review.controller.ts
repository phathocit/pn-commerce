import { Body, Controller, Delete, Get, Param, Post, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FilesInterceptor } from '@nestjs/platform-express';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { GuestReviewTokenDto, SaveGuestProductReviewDto, SaveProductReviewDto } from './product-review.dto';
import { ProductReviewService } from './product-review.service';
import { MAX_SIZE } from '../storage/constants/storage-folder.enum';
import { GuestReviewRateLimitGuard } from './guest-review-rate-limit.guard';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@ApiTags('Catalog - Product Reviews')
@Controller('catalog/products/:slug/reviews')
export class ProductReviewController {
  constructor(private readonly reviews: ProductReviewService) {}


  @Get()
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy đánh giá sản phẩm công khai' })
  list(@Param('slug') slug: string) {
    return this.reviews.list(slug);
  }

  @Post('guest/verify')
  @UseGuards(GuestReviewRateLimitGuard)
  @ApiOperation({ summary: 'Xác thực liên kết email đánh giá đơn khách vãng lai' })
  verifyGuest(@Param('slug') slug: string, @Body() dto: GuestReviewTokenDto) {
    return this.reviews.verifyGuestReview(slug, dto.token);
  }

  @Post('guest')
  @UseGuards(GuestReviewRateLimitGuard)
  @UseInterceptors(FilesInterceptor('images', 3, { limits: { fileSize: MAX_SIZE } }))
  @ApiOperation({ summary: 'Gửi đánh giá bằng liên kết email của đơn khách vãng lai' })
  saveGuest(
    @Param('slug') slug: string,
    @Body() dto: SaveGuestProductReviewDto,
    @UploadedFiles() images: Express.Multer.File[],
  ) {
    return this.reviews.saveGuestReview(slug, dto.token, dto, images ?? []);
  }

  @Delete('guest')
  @UseGuards(GuestReviewRateLimitGuard)
  @ApiOperation({ summary: 'Gỡ đánh giá bằng liên kết email của đơn khách vãng lai' })
  removeGuest(@Param('slug') slug: string, @Body() dto: GuestReviewTokenDto) {
    return this.reviews.removeGuest(slug, dto.token);
  }

  @Get('mine')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Kiểm tra quyền đánh giá và lấy đánh giá của khách',
  })
  mine(@Param('slug') slug: string, @CurrentUser() user: AuthUser) {
    return this.reviews.mine(slug, user.userId);
  }

  @Delete()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.CUSTOMER)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Gỡ đánh giá của khách hàng đã đăng nhập' })
  removeMine(@Param('slug') slug: string, @CurrentUser() user: AuthUser) {
    return this.reviews.removeMine(slug, user.userId);
  }

  @Post()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.CUSTOMER)
  @ApiBearerAuth()
  @UseInterceptors(FilesInterceptor('images', 3, { limits: { fileSize: MAX_SIZE } }))
  @ApiOperation({ summary: 'Đánh giá sản phẩm đã mua và hoàn tất' })
  save(
    @Param('slug') slug: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveProductReviewDto,
    @UploadedFiles() images: Express.Multer.File[],
  ) {
    return this.reviews.save(slug, user.userId, dto, images ?? []);
  }
}
