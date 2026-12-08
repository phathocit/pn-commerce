import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PcBuildPartKey } from 'generated/prisma/client';
import { BadRequestAppException } from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { ROLE } from 'src/common/constants/role.constant';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { PcBuildBudgetRangeDto, PcBuildGroupDto, PcBuildPresetDto } from './pc-build.dto';
import { PcBuildService } from './pc-build.service';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';
import { ProductService } from '../product/product.service';
import { isPcBuildCatalogPartKey, pcBuildCatalogPartTypes } from './pc-build-part-types';

@ApiTags('PC Builds')
@Controller('pc-builds')
export class PcBuildController {
  constructor(private readonly pcBuilds: PcBuildService, private readonly products: ProductService) {}

  @Get('products')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Danh sách sản phẩm theo khóa linh kiện PC Builder' })
  productsByPart(@Query() query: Record<string, string>) {
    const partKey = query.partKey?.toUpperCase();
    if (!partKey || !isPcBuildCatalogPartKey(partKey)) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'partKey', message: 'Loại linh kiện không hợp lệ.' }]);
    return this.products.findAllPublic({
      ...query,
      productTypes: [...pcBuildCatalogPartTypes[partKey]],
      productType: undefined,
      sort: query.sort ?? 'newest',
    });
  }

  @Get('groups')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  groups() {
    return this.pcBuilds.listPublicGroups();
  }

  @Get()
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({ summary: 'Danh sách cấu hình PC mẫu theo nhu cầu' })
  list(@Query('categoryId') categoryId?: string) {
    return this.pcBuilds.listPublic(categoryId);
  }
}

@ApiTags('Admin - PC Builds')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(ROLE.ADMIN)
@Controller('admin/pc-builds')
export class AdminPcBuildController {
  constructor(private readonly pcBuilds: PcBuildService) {}

  @Get('groups')
  groups() {
    return this.pcBuilds.listAdminGroups();
  }

  @Post('groups')
  createGroup(@Body() dto: PcBuildGroupDto, @CurrentUser() user: AuthUser) {
    return this.pcBuilds.createGroup(dto, user.userId);
  }

  @Patch('groups/:id')
  updateGroup(@Param('id') id: string, @Body() dto: PcBuildGroupDto, @CurrentUser() user: AuthUser) {
    return this.pcBuilds.updateGroup(id, dto, user.userId);
  }

  @Post('groups/:id/budget-ranges')
  createBudgetRange(@Param('id') id: string, @Body() dto: PcBuildBudgetRangeDto, @CurrentUser() user: AuthUser) {
    return this.pcBuilds.createBudgetRange(id, dto, user.userId);
  }

  @Patch('budget-ranges/:id')
  updateBudgetRange(@Param('id') id: string, @Body() dto: PcBuildBudgetRangeDto, @CurrentUser() user: AuthUser) {
    return this.pcBuilds.updateBudgetRange(id, dto, user.userId);
  }

  @Get()
  list(@Query('categoryId') categoryId?: string) {
    return this.pcBuilds.listAdmin(categoryId);
  }

  @Get('variants')
  searchVariants(@Query('partKey') partKey: string, @Query('q') q = '') {
    if (!Object.values(PcBuildPartKey).includes(partKey as PcBuildPartKey)) throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'partKey', message: 'Loại linh kiện không hợp lệ.' }]);
    return this.pcBuilds.searchVariants(partKey as PcBuildPartKey, q);
  }

  @Post()
  create(@Body() dto: PcBuildPresetDto, @CurrentUser() user: AuthUser) {
    return this.pcBuilds.create(dto, user.userId);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: PcBuildPresetDto, @CurrentUser() user: AuthUser) {
    return this.pcBuilds.update(id, dto, user.userId);
  }
}
