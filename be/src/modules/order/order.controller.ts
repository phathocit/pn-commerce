import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { OptionalAccessTokenGuard } from 'src/common/guards/optional-access-token.guard';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { AvailableCouponsDto, CouponPreviewDto, CreateOrderDto } from './dto/create-order.dto';
import { OrderService } from './order.service';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ROLE } from 'src/common/constants/role.constant';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { PaymentService } from '../payment/payment.service';
import { ShippingOptionsDto } from './dto/shipping-options.dto';
import { UpdateManualShippingAddressDto } from './dto/update-manual-shipping-address.dto';
import { UpdateOrderItemShippingDimensionsDto } from './dto/update-order-item-shipping-dimensions.dto';
import { UpdatePcBuildShippingPackagesDto } from './dto/update-pc-build-shipping-packages.dto';
import {
  ConfirmShippingDto,
  QuoteShippingConfirmationDto,
  QuoteShippingOptionsDto,
} from './dto/confirm-shipping.dto';
import { ReceiveOrderStockDto } from './dto/receive-order-stock.dto';
import { GuestOrderLookupService } from './guest-order-lookup.service';
import {
  RequestGuestOrderLookupCodeDto,
  VerifyGuestOrderLookupCodeDto,
} from './dto/guest-order-lookup.dto';
import {
  CreateManualShipmentDto,
  UpdateManualShipmentDto,
} from './dto/manual-shipment.dto';
import { ReconcileShipmentFeeDto } from './dto/shipment-fee-reconciliation.dto';
import { getClientIp } from 'src/common/utils/client-ip.util';
import { GuestOrderRateLimitGuard } from './guest-order-rate-limit.guard';
import { ShippingQuoteRateLimitGuard } from './shipping-quote-rate-limit.guard';

@ApiTags('Commerce - Guest order lookup')
@Controller('orders/guest-lookup')
export class GuestOrderLookupController {
  constructor(private readonly lookup: GuestOrderLookupService) {}

  @Post('request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  requestCode(
    @Body() dto: RequestGuestOrderLookupCodeDto,
    @Req() request: Request,
  ) {
    return this.lookup.requestCode(
      dto,
      getClientIp(request),
    );
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  verifyCode(@Body() dto: VerifyGuestOrderLookupCodeDto, @Req() request: Request) {
    return this.lookup.verifyCode(dto, getClientIp(request));
  }
}

@ApiTags('Commerce - Orders')
@Controller('orders')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post('coupon-preview')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Kiểm tra voucher cho giỏ hàng của khách đã đăng nhập' })
  previewCoupon(@CurrentUser() user: AuthUser, @Body() dto: CouponPreviewDto) {
    return this.orderService.previewCoupon(user.userId, dto);
  }

  @Post('available-coupons')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Danh sách voucher khách hàng có thể chọn' })
  availableCoupons(@CurrentUser() user: AuthUser, @Body() dto: AvailableCouponsDto) {
    return this.orderService.listAvailableCoupons(user.userId, dto);
  }

  @Post()
  @UseGuards(OptionalAccessTokenGuard, GuestOrderRateLimitGuard)
  @ApiOperation({ summary: 'Tạo đơn hàng COD và giữ tồn kho khả dụng' })
  create(@Body() dto: CreateOrderDto, @Req() request: Request) {
    return this.orderService.create(
      request.user?.userId,
      dto,
      getClientIp(request),
    );
  }

  @Post('shipping-options')
  @UseGuards(AccessTokenGuard, ShippingQuoteRateLimitGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Báo phí vận chuyển theo giỏ hàng và địa chỉ' })
  shippingOptions(
    @CurrentUser() user: AuthUser,
    @Body() dto: ShippingOptionsDto,
  ) {
    return this.orderService.shippingOptions(user.userId, dto);
  }

  @Get('mine')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lịch sử đơn hàng của tài khoản hiện tại' })
  listMine(
    @CurrentUser() user: AuthUser,
    @Query()
    query: {
      page?: string;
      limit?: string;
      q?: string;
      from?: string;
      to?: string;
      status?: string;
    },
  ) {
    return this.orderService.listMine(user.userId, query);
  }

  @Get('mine/:id')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Chi tiết đơn hàng của tài khoản hiện tại' })
  getMine(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orderService.findMineById(user.userId, id);
  }

  @Post('mine/:id/retry-payment')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tạo lại thanh toán VNPay cho đơn đã thất bại' })
  retryVnpayPayment(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Req() request: Request,
  ) {
    return this.orderService.retryVnpayPayment(
      user.userId,
      id,
      getClientIp(request),
    );
  }

  @Get('mine/:id/confirmation-email')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Trạng thái email xác nhận đơn hàng của tài khoản hiện tại',
  })
  getMineConfirmationEmail(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.orderService.getMineConfirmationEmailStatus(user.userId, id);
  }
}

@ApiTags('Admin - Orders')
@Controller('admin/orders')
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles(ROLE.ADMIN)
@ApiBearerAuth()
export class AdminOrderController {
  constructor(
    private readonly orderService: OrderService,
    private readonly paymentService: PaymentService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách đơn hàng quản trị' })
  list(
    @Query()
    query: {
      page?: string;
      limit?: string;
      status?: string;
      q?: string;
      paymentMethod?: string;
      paymentStatus?: string;
      confirmationEmailStatus?: string;
      shippingProvider?: string;
      shippingFulfillmentMode?: string;
      shipmentStatus?: string;
      shipmentState?: string;
      shippingOnly?: string;
      dateFrom?: string;
      dateTo?: string;
    },
  ) {
    return this.orderService.listAdmin(query);
  }

  @Get('shipping-fee-reconciliation')
  @ApiOperation({ summary: 'Danh sách và tổng hợp chi phí vận chuyển' })
  listShippingFeeReconciliation(
    @Query()
    query: {
      page?: string;
      limit?: string;
      dateFrom?: string;
      dateTo?: string;
      provider?: string;
      status?: string;
      q?: string;
    },
  ) {
    return this.orderService.listShipmentFeeReconciliation(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết đơn hàng quản trị' })
  get(@Param('id') id: string) {
    return this.orderService.findAdminById(id);
  }

  @Post(':id/receive-stock')
  @ApiOperation({
    summary: 'Nhập hàng và giữ cho một mặt hàng của đơn đặt theo yêu cầu',
  })
  receiveStock(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: ReceiveOrderStockDto,
  ) {
    return this.orderService.receiveOrderOnRequestStock(
      id,
      user.userId,
      body.itemId,
      body.quantity,
    );
  }

  @Post(':id/reconcile-payment')
  @ApiOperation({ summary: 'Đối soát thủ công trạng thái thanh toán VNPay' })
  reconcilePayment(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.paymentService.reconcileVnpayOrder(id, user.userId);
  }

  @Post(':id/shipment')
  createShipment(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.orderService.createShipment(id, user.userId);
  }

  @Post(':id/shipment/manual')
  @ApiOperation({ summary: 'Admin ghi nhận vận chuyển ngoài hệ thống' })
  createManualShipment(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: CreateManualShipmentDto,
  ) {
    return this.orderService.createManualShipment(id, user.userId, body);
  }

  @Patch(':id/shipment/manual')
  @ApiOperation({
    summary: 'Admin cập nhật trạng thái vận chuyển ngoài hệ thống',
  })
  updateManualShipment(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateManualShipmentDto,
  ) {
    return this.orderService.updateManualShipment(id, user.userId, body);
  }

  @Patch(':id/shipping-provider')
  assignShippingProvider(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body()
    body: { provider?: string; serviceId?: string; quotedShippingFee?: number },
  ) {
    if (body?.provider !== 'GHN' && body?.provider !== 'AHAMOVE')
      throw new BadRequestException('Chọn GHN hoặc Ahamove.');
    if (
      body.serviceId !== undefined &&
      (typeof body.serviceId !== 'string' || body.serviceId.length > 100)
    )
      throw new BadRequestException('Dịch vụ vận chuyển không hợp lệ.');
    if (
      body.quotedShippingFee !== undefined &&
      (!Number.isSafeInteger(body.quotedShippingFee) ||
        body.quotedShippingFee < 0 ||
        body.quotedShippingFee > 100_000_000)
    )
      throw new BadRequestException('Phí hãng báo không hợp lệ.');
    return this.orderService.assignManualShippingProvider(
      id,
      user.userId,
      body.provider,
      body.serviceId,
      body.quotedShippingFee,
    );
  }

  @Patch(':id/shipment/fee-reconciliation')
  @ApiOperation({
    summary: 'Ghi nhận cước cuối theo chứng từ và đối soát vận chuyển',
  })
  reconcileShipmentFee(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: ReconcileShipmentFeeDto,
  ) {
    return this.orderService.reconcileShipmentFee(id, user.userId, body);
  }

  @Patch(':id/shipping-address')
  updateManualShippingAddress(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateManualShippingAddressDto,
  ) {
    return this.orderService.updateManualShippingAddress(id, user.userId, body);
  }

  @Patch(':id/shipping-item-dimensions')
  updateShippingItemDimensions(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateOrderItemShippingDimensionsDto,
  ) {
    return this.orderService.updateShippingItemDimensions(id, user.userId, body);
  }

  @Patch(':id/pc-build-shipping-packages')
  updatePcBuildShippingPackages(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: UpdatePcBuildShippingPackagesDto,
  ) {
    return this.orderService.updatePcBuildShippingPackages(id, user.userId, body);
  }

  @Patch(':id/shipping-confirmation')
  @ApiOperation({
    summary: 'Admin xác nhận địa chỉ và phí cho đơn cần gọi khách',
  })
  confirmShipping(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: ConfirmShippingDto,
  ) {
    return this.orderService.confirmShipping(id, user.userId, body);
  }

  @Post(':id/shipping-confirmation/quote')
  @ApiOperation({
    summary: 'Báo phí lại địa chỉ đã xác nhận qua hãng vận chuyển',
  })
  quoteShippingConfirmation(
    @Param('id') id: string,
    @Body() body: QuoteShippingConfirmationDto,
  ) {
    return this.orderService.quoteShippingConfirmation(id, body);
  }

  @Post(':id/shipping-confirmation/quotes')
  @ApiOperation({
    summary: 'Báo phí đồng thời từ các hãng vận chuyển khả dụng',
  })
  quoteShippingConfirmationOptions(
    @Param('id') id: string,
    @Body() body: QuoteShippingOptionsDto,
  ) {
    return this.orderService.quoteShippingConfirmationOptions(id, body);
  }

  @Post(':id/shipment/sync')
  syncShipment(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.orderService.syncShipment(id, user.userId);
  }

  @Post(':id/shipment/retry-ahamove')
  retryAhamoveShipment(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.orderService.retryReturnedAhamoveShipment(id, user.userId);
  }

  @Get(':id/shipment/operations')
  shipmentOperations(@Param('id') id: string) {
    return this.orderService.getShipmentOperations(id);
  }

  @Get(':id/shipment/print')
  shipmentPrint(@Param('id') id: string, @Query('size') size?: string) {
    const safeSize = (
      ['A5', '80x80', '52x70'].includes(size ?? '') ? size : 'A5'
    ) as 'A5' | '80x80' | '52x70';
    return this.orderService.getShipmentPrintUrl(id, safeSize);
  }

  @Post(':id/shipment/:action')
  shipmentAction(
    @Param('id') id: string,
    @Param('action') action: string,
    @Body() body: { codAmount?: number },
    @CurrentUser() user: AuthUser,
  ) {
    if (!['cancel', 'return', 'redeliver', 'cod'].includes(action))
      throw new BadRequestException('Thao tác vận đơn không hợp lệ.');
    return this.orderService.shipmentAction(
      id,
      action as 'cancel' | 'return' | 'redeliver' | 'cod',
      body?.codAmount,
      user.userId,
    );
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Cập nhật trạng thái hoặc hủy đơn và hoàn tồn kho' })
  updateStatus(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.orderService.updateStatus(id, user.userId, dto);
  }
}
