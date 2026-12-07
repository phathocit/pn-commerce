import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  UseGuards,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProductService } from './product.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { PublicProductCatalogRateLimitGuard } from './public-product-catalog-rate-limit.guard';

@ApiTags('Catalog - Products')
@Controller()
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  // ======================================================
  // PUBLIC CATALOG ENDPOINTS
  // ======================================================

  @Get('catalog/products')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy danh sách sản phẩm công khai (Catalog)' })
  findAllPublic(@Query() query: any) {
    return this.productService.findAllPublic(query);
  }

  @Get('catalog/products/suggestions')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Gợi ý sản phẩm công khai theo từ khóa' })
  findSearchSuggestions(@Query('q') query: string, @Query('page') page?: string) {
    return this.productService.findSearchSuggestions(query, page);
  }

  @Get('catalog/products/newest')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy danh sách sản phẩm mới công khai' })
  findNewestPublic() {
    return this.productService.findNewestPublic();
  }

  @Get('catalog/products/best-selling')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy sản phẩm bán chạy theo số lượng đơn hoàn tất' })
  findBestSellingPublic() {
    return this.productService.findBestSellingPublic();
  }

  @Get('catalog/products/on-sale')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy sản phẩm giảm giá theo khoảng ngày, ưu tiên mức giảm cao' })
  findOnSalePublic() {
    return this.productService.findOnSalePublic('DATE_RANGE');
  }

  @Get('catalog/products/flash-sale')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy sản phẩm đang trong khung giờ flash sale' })
  findFlashSalePublic() {
    return this.productService.findOnSalePublic('DAILY_WINDOW');
  }

  @Get('catalog/products/:slug')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy chi tiết sản phẩm công khai theo Slug' })
  findOnePublic(@Param('slug') slug: string) {
    return this.productService.findOnePublicBySlug(slug);
  }

  // ======================================================
  // ADMIN CATALOG ENDPOINTS
  // ======================================================

  @Post('admin/catalog/products')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo mới sản phẩm kèm Variants và Options (Admin)' })
  create(@CurrentUser() user: AuthUser, @Body() createProductDto: CreateProductDto) {
    return this.productService.create(createProductDto, user.userId);
  }

  @Get('admin/catalog/products')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lấy danh sách tất cả sản phẩm (Admin)' })
  findAllAdmin(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('condition') condition?: string,
    @Query('categoryId') categoryId?: string,
    @Query('brandId') brandId?: string,
  ) {
    return this.productService.findAllAdmin({ page: Number(page), limit: Number(limit), q, status, condition, categoryId, brandId });
  }

  @Get('admin/catalog/products/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lấy chi tiết sản phẩm đầy đủ (Admin)' })
  findOneAdmin(@Param('id') id: string) {
    return this.productService.findOneAdmin(id);
  }

  @Put('admin/catalog/products/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật sản phẩm, Variants và Options (Admin)' })
  update(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() updateProductDto: UpdateProductDto,
  ) {
    return this.productService.update(id, updateProductDto, user.userId);
  }

  @Delete('admin/catalog/products/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xoá mềm sản phẩm (Admin)' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.productService.remove(id, user.userId);
  }
}
