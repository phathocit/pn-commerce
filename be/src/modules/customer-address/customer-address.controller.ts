import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import {
  CustomerAddressDto,
  UpdateCustomerAddressDto,
} from './dto/customer-address.dto';
import { CustomerAddressService } from './customer-address.service';

@ApiTags('Customer - Addresses')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard)
@Controller('customer-addresses')
export class CustomerAddressController {
  constructor(private readonly addresses: CustomerAddressService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách địa chỉ đã lưu của tài khoản hiện tại' })
  list(@CurrentUser() user: AuthUser) {
    return this.addresses.list(user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Lưu địa chỉ giao hàng cho tài khoản hiện tại' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CustomerAddressDto) {
    return this.addresses.create(user.userId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cập nhật địa chỉ đã lưu' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerAddressDto,
  ) {
    return this.addresses.update(user.userId, id, dto);
  }

  @Patch(':id/default')
  @ApiOperation({ summary: 'Đặt địa chỉ làm mặc định' })
  setDefault(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.addresses.setDefault(user.userId, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa địa chỉ đã lưu' })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.addresses.remove(user.userId, id);
  }
}
