import { BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { OptionalAccessTokenGuard } from 'src/common/guards/optional-access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { LogisticsIntegrationService } from './logistics-integration.service';
import { AhamoveService, type AhamoveSettingsInput } from './ahamove.service';
import { getClientIp } from 'src/common/utils/client-ip.util';

type GhnEnvironment = 'STAGING' | 'PRODUCTION';
type AddressFormat = 'CURRENT' | 'LEGACY';

@ApiTags('Logistics integrations')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('ADMIN')
@Controller('logistics/admin')
export class LogisticsIntegrationController {
  constructor(private readonly integrations: LogisticsIntegrationService, private readonly ahamove: AhamoveService) {}

  @Get('settings')
  async settings() {
    return this.fullSettings();
  }

  @Patch('shipping-fallback-fees')
  async saveShippingFallbackFees(@CurrentUser() user: AuthUser, @Body() body: { fees?: unknown }) {
    if (!Array.isArray(body?.fees)) throw new BadRequestException('Danh sách phí dự phòng không hợp lệ.');
    await this.integrations.saveShippingFallbackFees(user.userId, body.fees);
    return this.fullSettings();
  }

  private async fullSettings() {
    return { ...await this.integrations.adminSettings(), ahamove: await this.ahamove.adminSettings() };
  }

  @Post('ahamove/test')
  testAhamove(@Body() body: AhamoveSettingsInput) {
    if (body?.apiKey !== undefined && (typeof body.apiKey !== 'string' || body.apiKey.length > 512) ||
      body?.mobile !== undefined && typeof body.mobile !== 'string' ||
      body?.apiDomain !== undefined && typeof body.apiDomain !== 'string')
      throw new BadRequestException('Thông tin Ahamove không hợp lệ.');
    return this.ahamove.test(body ?? {});
  }

  @Patch('ahamove')
  saveAhamove(@CurrentUser() user: AuthUser, @Body() body: AhamoveSettingsInput) {
    if (!body || typeof body.mobile !== 'string' || typeof body.apiDomain !== 'string' ||
      typeof body.pickupName !== 'string' || typeof body.pickupMobile !== 'string' ||
      typeof body.pickupAddress !== 'string' || typeof body.pickupLat !== 'number' || typeof body.pickupLng !== 'number' ||
      body.apiKey !== undefined && typeof body.apiKey !== 'string')
      throw new BadRequestException('Cấu hình Ahamove chưa đầy đủ.');
    return this.ahamove.save(user.userId, body);
  }

  @Delete('ahamove')
  removeAhamove(@CurrentUser() user: AuthUser) { return this.ahamove.remove(user.userId); }

  @Post('ahamove/webhook-secret')
  createAhamoveWebhookSecret(@CurrentUser() user: AuthUser) {
    return this.ahamove.createWebhookSecret(user.userId);
  }

  @Get('ahamove/services')
  ahamoveServices() { return this.ahamove.services(); }

  @Post('vietmap/test')
  testVietmap(@Body() body: { apiKey?: string }) {
    if (body?.apiKey !== undefined && (typeof body.apiKey !== 'string' || body.apiKey.length > 512))
      throw new BadRequestException('VietMap API key không hợp lệ.');
    return this.integrations.testVietmap(body?.apiKey);
  }

  @Patch('vietmap')
  async saveVietmap(@CurrentUser() user: AuthUser, @Body() body: { apiKey: string }) {
    if (typeof body?.apiKey !== 'string') throw new BadRequestException('VietMap API key không hợp lệ.');
    await this.integrations.saveVietmap(user.userId, body.apiKey);
    return this.fullSettings();
  }

  @Delete('vietmap')
  async removeVietmap(@CurrentUser() user: AuthUser) {
    await this.integrations.removeVietmap(user.userId);
    return this.fullSettings();
  }

  @Post('ghn/test')
  testGhn(@Body() body: { token?: string; shopId?: string; environment?: GhnEnvironment }) {
    this.validateGhnCredentials(body);
    return this.integrations.testGhn(body ?? {});
  }

  @Post('ghn/provinces')
  ghnProvinces(@Body() body: { token?: string; shopId?: string; environment?: GhnEnvironment }) {
    this.validateGhnCredentials(body);
    return this.integrations.testGhn(body ?? {});
  }

  @Post('ghn/wards')
  ghnWards(@Body() body: { token?: string; shopId?: string; environment?: GhnEnvironment; provinceId: number }) {
    this.validateGhnCredentials(body);
    if (typeof body?.provinceId !== 'number') throw new BadRequestException('Tỉnh/thành lấy hàng không hợp lệ.');
    return this.integrations.ghnWards(body);
  }

  @Patch('ghn')
  async saveGhn(@CurrentUser() user: AuthUser, @Body() body: {
    token?: string; shopId: string; environment: GhnEnvironment;
    originProvinceId: number; originProvinceName: string; originWardId: number; originWardName: string;
  }) {
    this.validateGhnCredentials(body);
    if (
      typeof body?.shopId !== 'string' || typeof body?.environment !== 'string' ||
      typeof body?.originProvinceName !== 'string' || typeof body?.originWardName !== 'string' ||
      typeof body?.originProvinceId !== 'number' || typeof body?.originWardId !== 'number'
    ) throw new BadRequestException('Thông tin cấu hình GHN chưa đầy đủ.');
    await this.integrations.saveGhn(user.userId, body as Parameters<LogisticsIntegrationService['saveGhn']>[1]);
    return this.fullSettings();
  }

  @Delete('ghn')
  async removeGhn(@CurrentUser() user: AuthUser) {
    await this.integrations.removeGhn(user.userId);
    return this.fullSettings();
  }

  @Post('ghn/webhook-secret')
  createGhnWebhookSecret(@CurrentUser() user: AuthUser) {
    return this.integrations.createGhnWebhookSecret(user.userId);
  }

  private validateGhnCredentials(body: { token?: string; shopId?: string; environment?: string } | undefined) {
    if (
      body?.token !== undefined && (typeof body.token !== 'string' || body.token.length > 512) ||
      body?.shopId !== undefined && (typeof body.shopId !== 'string' || !/^\d{1,12}$/.test(body.shopId.trim())) ||
      body?.environment !== undefined && body.environment !== 'STAGING' && body.environment !== 'PRODUCTION'
    ) throw new BadRequestException('GHN Token, Shop ID hoặc môi trường không hợp lệ.');
  }
}

@ApiTags('Logistics - customer checkout')
@ApiBearerAuth()
@UseGuards(OptionalAccessTokenGuard)
@Controller('logistics')
export class LogisticsCustomerController {
  constructor(private readonly integrations: LogisticsIntegrationService) {}

  @Get('addresses/provinces')
  addressProvinces(@Query('format') format: AddressFormat = 'CURRENT') {
    return this.integrations.checkoutAddressProvinces(this.addressFormat(format));
  }

  @Get('shipping-fallback-fee')
  checkoutShippingFallbackFee(@Query('format') format: AddressFormat = 'CURRENT', @Query('provinceCode') provinceCode = '') {
    return this.integrations.checkoutShippingFallbackFee(this.addressFormat(format), provinceCode);
  }

  @Get('addresses/provinces/:provinceCode/wards')
  addressWards(@Param('provinceCode') provinceCode: string, @Query('format') format: AddressFormat = 'CURRENT') {
    return this.integrations.checkoutAddressWards(provinceCode, this.addressFormat(format));
  }

  @Get('addresses/provinces/:provinceCode/districts')
  addressDistricts(@Param('provinceCode') provinceCode: string) {
    return this.integrations.checkoutAddressDistricts(provinceCode);
  }

  @Get('addresses/districts/:districtCode/wards')
  districtWards(@Param('districtCode') districtCode: string) {
    return this.integrations.checkoutDistrictWards(districtCode);
  }

  @Get('addresses/suggest')
  @UseGuards(AccessTokenGuard)
  suggestAddress(@CurrentUser() user: AuthUser, @Query('q') query: string, @Query('format') format: AddressFormat = 'CURRENT', @Req() request: Request) {
    return this.integrations.suggestVietmap(user.userId, query, this.addressFormat(format), getClientIp(request));
  }

  @Post('addresses/place')
  @UseGuards(AccessTokenGuard)
  placeAddress(@CurrentUser() user: AuthUser, @Body() body: { refId?: string; format?: AddressFormat }, @Req() request: Request) {
    if (typeof body?.refId !== 'string') throw new BadRequestException('Hãy chọn một địa chỉ trong danh sách gợi ý.');
    return this.integrations.resolveVietmapPlace(body.refId, this.addressFormat(body.format ?? 'CURRENT'), user.userId, getClientIp(request));
  }

  private addressFormat(format: AddressFormat): AddressFormat {
    if (format !== 'CURRENT' && format !== 'LEGACY') throw new BadRequestException('Kiểu địa chỉ không hợp lệ.');
    return format;
  }
}

@ApiTags('Logistics - carrier callbacks')
@Controller('logistics/webhooks')
export class LogisticsWebhookController {
  constructor(private readonly ahamove: AhamoveService, private readonly integrations: LogisticsIntegrationService) {}

  @Post('ahamove')
  @HttpCode(200)
  ahamoveCallback(@Body() body: unknown, @Headers('x-vnx-ahamove-secret') secret?: string) {
    return this.ahamove.handleWebhook(body, secret);
  }

  @Post('ghn')
  @HttpCode(200)
  ghnCallback(@Body() body: unknown, @Headers('x-vnx-ghn-secret') secret?: string) {
    return this.integrations.handleGhnWebhook(body, secret);
  }
}
