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
import { ProductTypeService } from './product-type.service';
import { CreateProductTypeDto } from './dto/create-product-type.dto';
import { UpdateProductTypeDto } from './dto/update-product-type.dto';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import type { ProductTypeResponse } from './responses/product-type.response';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@ApiTags('Catalog - Product Types')
@Controller('catalog/product-types')
export class ProductTypeController {
  constructor(private readonly productTypeService: ProductTypeService) {}

  // ======================================================
  // CREATE PRODUCT TYPE (ADMIN)
  // ======================================================

  @Post()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo mới loại sản phẩm (Admin)' })
  create(@Body() dto: CreateProductTypeDto): Promise<ProductTypeResponse> {
    return this.productTypeService.create(dto);
  }

  // ======================================================
  // GET ALL PRODUCT TYPES (PUBLIC)
  // ======================================================

  @Get()
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy danh sách tất cả loại sản phẩm' })
  findAll(): Promise<ProductTypeResponse[]> {
    return this.productTypeService.findAll();
  }

  // ======================================================
  // GET ONE PRODUCT TYPE (PUBLIC)
  // ======================================================

  @Get(':id')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Lấy chi tiết loại sản phẩm theo ID' })
  findOne(@Param('id') id: string): Promise<ProductTypeResponse> {
    return this.productTypeService.findOne(id);
  }

  // ======================================================
  // UPDATE PRODUCT TYPE (ADMIN)
  // ======================================================

  @Put(':id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật loại sản phẩm (Admin)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProductTypeDto,
  ): Promise<ProductTypeResponse> {
    return this.productTypeService.update(id, dto);
  }

  // ======================================================
  // DELETE PRODUCT TYPE (ADMIN)
  // ======================================================

  @Delete(':id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xoá mềm loại sản phẩm (Admin)' })
  remove(@Param('id') id: string): Promise<ProductTypeResponse> {
    return this.productTypeService.remove(id);
  }
}
