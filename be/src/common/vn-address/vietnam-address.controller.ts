import { Controller, Get, Param } from '@nestjs/common';
import { VietnamAddressService } from './vietnam-address.service';

@Controller('addresses')
export class VietnamAddressController {
  constructor(private readonly addressService: VietnamAddressService) {}

  @Get('provinces')
  listProvinces() {
    return this.addressService.listProvinces();
  }

  @Get('provinces/:provinceCode/wards')
  listWards(@Param('provinceCode') provinceCode: string) {
    return this.addressService.listWards(provinceCode);
  }
}
