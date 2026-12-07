import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CategoryService } from './category.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import type { CategoryResponse } from './responses/category.response';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@ApiTags('Catalog - Categories')
@Controller('catalog/categories')
export class CategoryController {
  constructor(private readonly categoryService: CategoryService) {}

  // ======================================================
  // CREATE CATEGORY (ADMIN)
  // ======================================================

  @Post()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo mới danh mục sản phẩm (Admin)' })
  create(@Body() dto: CreateCategoryDto): Promise<CategoryResponse> {
    return this.categoryService.create(dto);
  }

  // ======================================================
  // GET ALL CATEGORIES (PUBLIC)
  // ======================================================

  @Get()
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy danh sách tất cả danh mục' })
  findAll(): Promise<CategoryResponse[]> {
    return this.categoryService.findAll();
  }

  @Get('navigation')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy cây danh mục đang hoạt động cho điều hướng' })
  findNavigation(): Promise<CategoryResponse[]> {
    return this.categoryService.findNavigation();
  }

  // ======================================================
  // GET ONE CATEGORY (PUBLIC)
  // ======================================================

  @Get(':id')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy chi tiết danh mục theo ID' })
  findOne(@Param('id') id: string): Promise<CategoryResponse> {
    return this.categoryService.findOne(id);
  }

  // ======================================================
  // UPDATE CATEGORY (ADMIN)
  // ======================================================

  @Put(':id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật danh mục sản phẩm (Admin)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<CategoryResponse> {
    return this.categoryService.update(id, dto);
  }

  // ======================================================
  // DELETE CATEGORY (ADMIN)
  // ======================================================

  @Delete(':id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xoá mềm danh mục sản phẩm (Admin)' })
  remove(@Param('id') id: string): Promise<CategoryResponse> {
    return this.categoryService.remove(id);
  }
}
