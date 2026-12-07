import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SpecificationService } from './specification.service';
import { CreateSpecificationGroupDto } from './dto/create-specification-group.dto';
import { UpdateSpecificationGroupDto } from './dto/update-specification-group.dto';
import { CreateSpecificationDefinitionDto } from './dto/create-specification-definition.dto';
import { UpdateSpecificationDefinitionDto } from './dto/update-specification-definition.dto';
import { CreateSpecificationOptionDto } from './dto/create-specification-option.dto';
import { UpdateSpecificationOptionDto } from './dto/update-specification-option.dto';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import { PublicProductCatalogRateLimitGuard } from '../product/public-product-catalog-rate-limit.guard';

@ApiTags('Catalog - Specifications')
@Controller()
export class SpecificationController {
  constructor(private readonly specificationService: SpecificationService) {}

  // ======================================================
  // PUBLIC GET SPECIFICATIONS FOR PRODUCT TYPE
  // ======================================================

  @Get('catalog/product-types/:id/specifications')
  @UseGuards(PublicProductCatalogRateLimitGuard)
  @ApiOperation({
    summary: 'Lấy danh sách nhóm và thông số kỹ thuật theo loại sản phẩm',
  })
  getGroupsByProductType(@Param('id') productTypeId: string) {
    return this.specificationService.getGroupsByProductType(productTypeId);
  }

  // ======================================================
  // SPECIFICATION GROUPS (ADMIN)
  // ======================================================

  @Post('admin/specification-groups')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo mới nhóm thông số (Admin)' })
  createGroup(@Body() dto: CreateSpecificationGroupDto) {
    return this.specificationService.createGroup(dto);
  }

  @Put('admin/specification-groups/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật nhóm thông số (Admin)' })
  updateGroup(
    @Param('id') id: string,
    @Body() dto: UpdateSpecificationGroupDto,
  ) {
    return this.specificationService.updateGroup(id, dto);
  }

  @Delete('admin/specification-groups/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xóa nhóm thông số (Admin)' })
  deleteGroup(@Param('id') id: string) {
    return this.specificationService.deleteGroup(id);
  }

  // ======================================================
  // SPECIFICATION DEFINITIONS (ADMIN)
  // ======================================================

  @Post('admin/specification-definitions')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo mới định nghĩa thông số (Admin)' })
  createDefinition(@Body() dto: CreateSpecificationDefinitionDto) {
    return this.specificationService.createDefinition(dto);
  }

  @Put('admin/specification-definitions/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật định nghĩa thông số (Admin)' })
  updateDefinition(
    @Param('id') id: string,
    @Body() dto: UpdateSpecificationDefinitionDto,
  ) {
    return this.specificationService.updateDefinition(id, dto);
  }

  @Delete('admin/specification-definitions/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xóa định nghĩa thông số (Admin)' })
  deleteDefinition(@Param('id') id: string) {
    return this.specificationService.deleteDefinition(id);
  }

  // ======================================================
  // SPECIFICATION OPTIONS (ADMIN)
  // ======================================================

  @Post('admin/specification-options')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo mới tùy chọn thông số (Admin)' })
  createOption(@Body() dto: CreateSpecificationOptionDto) {
    return this.specificationService.createOption(dto);
  }

  @Put('admin/specification-options/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cập nhật tùy chọn thông số (Admin)' })
  updateOption(
    @Param('id') id: string,
    @Body() dto: UpdateSpecificationOptionDto,
  ) {
    return this.specificationService.updateOption(id, dto);
  }

  @Delete('admin/specification-options/:id')
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles(ROLE.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Xóa tùy chọn thông số (Admin)' })
  deleteOption(@Param('id') id: string) {
    return this.specificationService.deleteOption(id);
  }
}
