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
import { BrandService } from './brand.service';
import { CreateBrandDto } from './dto/create-brand.dto';
import { UpdateBrandDto } from './dto/update-brand.dto';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import type { BrandResponse } from './responses/brand.response';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@ApiTags('Catalog - Brands')
@Controller('catalog/brands')
export class BrandController {
  constructor(private readonly brandService: BrandService) {}

  // ======================================================
  // CREATE BRAND (ADMIN)
  // ======================================================

  @Post()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo mới thương hiệu (Admin)' })
  create(@Body() dto: CreateBrandDto): Promise<BrandResponse> {
    return this.brandService.create(dto);
  }

  // ======================================================
  // GET ALL BRANDS (PUBLIC)
  // ======================================================

  @Get()
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy danh sách tất cả thương hiệu' })
  findAll(): Promise<BrandResponse[]> {
    return this.brandService.findAll();
  }

  // ======================================================
  // GET ONE BRAND (PUBLIC)
  // ======================================================

  @Get(':id')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy chi tiết thương hiệu theo ID' })
  findOne(@Param('id') id: string): Promise<BrandResponse> {
    return this.brandService.findOne(id);
  }

  // ======================================================
  // UPDATE BRAND (ADMIN)
  // ======================================================

  @Put(':id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật thương hiệu (Admin)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateBrandDto,
  ): Promise<BrandResponse> {
    return this.brandService.update(id, dto);
  }

  // ======================================================
  // DELETE BRAND (ADMIN)
  // ======================================================

  @Delete(':id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xoá mềm thương hiệu (Admin)' })
  remove(@Param('id') id: string): Promise<BrandResponse> {
    return this.brandService.remove(id);
  }
}
