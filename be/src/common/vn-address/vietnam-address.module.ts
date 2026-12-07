import { Module } from '@nestjs/common';

import { VietnamAddressService } from './vietnam-address.service';
import { VietnamAddressController } from './vietnam-address.controller';

@Module({
  providers: [VietnamAddressService],
  exports: [VietnamAddressService],
  controllers: [VietnamAddressController],
})
export class VietnamAddressModule {}
