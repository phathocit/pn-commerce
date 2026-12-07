import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PaymentService } from './payment.service';
import type { VnpayParams } from './vnpay.service';

@Controller('payments')
export class PaymentController {
  constructor(private readonly payments: PaymentService) {}

  @Get('vnpay/availability') availability() { return this.payments.availability(); }

  @Get('vnpay/verify-return') verifyReturn(@Query() params: VnpayParams) {
    return this.payments.verifyReturn(params);
  }

  @Get('vnpay/ipn') async ipn(@Query() params: VnpayParams, @Res() response: Response) {
    return response.status(200).json(await this.payments.handleIpn(params));
  }
}
