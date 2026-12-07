import { Module } from '@nestjs/common';
import { LogisticsIntegrationModule } from '../logistics/logistics-integration.module';
import { CustomerAddressController } from './customer-address.controller';
import { CustomerAddressService } from './customer-address.service';

@Module({
  imports: [LogisticsIntegrationModule],
  controllers: [CustomerAddressController],
  providers: [CustomerAddressService],
})
export class CustomerAddressModule {}
