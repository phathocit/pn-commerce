import {
  BadRequestException,
  Body,
  Delete,
  Controller,
  Get,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { IntegrationSettingsService } from './integration-settings.service';
import type { AiSettingsInput, FacebookSettingsInput, IntegrationSettingsInput } from './integration-settings.service';

@ApiTags('Integrations')
@Controller('integrations')
export class IntegrationSettingsController {
  constructor(private readonly settings: IntegrationSettingsService) {}

  @Get('public')
  publicSettings() {
    return this.settings.publicSettings();
  }

  @Get('admin/settings')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  adminSettings() {
    return this.settings.adminSettings();
  }

  @Get('admin/ai')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  adminAiSettings() {
    return this.settings.adminAiSettings();
  }

  @Patch('admin/ai')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  async saveAiSettings(@CurrentUser() user: AuthUser, @Body() body: AiSettingsInput) {
    this.validateAi(body);
    return this.settings.saveAiSettings(user.userId, body);
  }

  @Post('admin/ai/test')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  async testAiSettings(@Body() body: AiSettingsInput) {
    this.validateAi(body);
    return this.settings.testAiSettings(body);
  }

  @Post('admin/test-smtp')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  async testSmtp(@Body() body: IntegrationSettingsInput) {
    await this.validate(body);
    return this.settings.testSmtp(body);
  }

  @Patch('admin/settings')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  async save(@CurrentUser() user: AuthUser, @Body() body: IntegrationSettingsInput) {
    await this.validate(body);
    return this.settings.save(user.userId, body);
  }

  @Post('admin/test-facebook')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  async testFacebook(@Body() body: FacebookSettingsInput) {
    this.validateFacebook(body, false);
    return this.settings.testFacebook(body);
  }

  @Patch('admin/facebook')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  async saveFacebook(@CurrentUser() user: AuthUser, @Body() body: FacebookSettingsInput) {
    this.validateFacebook(body, true);
    return this.settings.saveFacebook(user.userId, body);
  }

  @Delete('admin/facebook')
  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles('ADMIN')
  async disconnectFacebook(@CurrentUser() user: AuthUser) {
    return this.settings.disconnectFacebook(user.userId);
  }

  private validateFacebook(body: FacebookSettingsInput, isSave: boolean) {
    if (!body || typeof body !== 'object')
      throw new BadRequestException('Cấu hình Facebook không hợp lệ.');
    const fields: (keyof FacebookSettingsInput)[] = [
      'facebookPageId',
      'facebookPageAccessToken',
      'facebookAppSecret',
      'facebookVerifyToken',
    ];
    for (const field of fields) {
      const value = body[field];
      if (value !== undefined && (typeof value !== 'string' || value.length > 2048))
        throw new BadRequestException('Thông tin Facebook không hợp lệ hoặc quá dài.');
    }
    if (body.facebookPageId !== undefined && !/^\d{5,30}$/.test(body.facebookPageId.trim()))
      throw new BadRequestException('Page ID phải là chuỗi chữ số của Facebook Page.');
    if (isSave && body.facebookAppSecret !== undefined && body.facebookAppSecret.trim().length < 12)
      throw new BadRequestException('App Secret phải có ít nhất 12 ký tự.');
    if (isSave && body.facebookVerifyToken !== undefined && body.facebookVerifyToken.trim().length < 16)
      throw new BadRequestException('Verify Token phải có ít nhất 16 ký tự.');
  }

  private validateAi(body: AiSettingsInput) {
    if (!body || typeof body !== 'object') throw new BadRequestException('Cấu hình AI không hợp lệ.');
    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') throw new BadRequestException('Trạng thái AI không hợp lệ.');
    if (body.provider !== undefined && body.provider !== 'openrouter') throw new BadRequestException('Provider hiện được hỗ trợ là OpenRouter.');
    if (body.model !== undefined && (typeof body.model !== 'string' || body.model.trim().length < 1 || body.model.length > 160)) throw new BadRequestException('Model phải có từ 1 đến 160 ký tự.');
    if (body.apiKey !== undefined && (typeof body.apiKey !== 'string' || body.apiKey.length > 512)) throw new BadRequestException('API key không hợp lệ.');
  }

  private async validate(body: IntegrationSettingsInput) {
    if (!body || typeof body !== 'object')
      throw new BadRequestException('Cấu hình không hợp lệ.');
    const stringFields: (keyof IntegrationSettingsInput)[] = [
      'googleClientId',
      'smtpHost',
      'smtpUser',
      'smtpPassword',
      'smtpFrom',
      'vnpayTmnCode',
      'vnpayHashSecret',
      'vnpayPaymentUrl',
      'vnpayReturnUrl',
      'vnpayIpnUrl',
    ];
    for (const field of stringFields) {
      const value = body[field];
      if (value !== undefined && typeof value !== 'string')
        throw new BadRequestException('Thông tin cấu hình không hợp lệ.');
      if (typeof value === 'string' && value.length > 512)
        throw new BadRequestException(
          'Thông tin cấu hình vượt quá độ dài cho phép.',
        );
      if (
        field !== 'smtpPassword' && field !== 'vnpayHashSecret' &&
        value !== undefined &&
        value.trim().length === 0
      )
        throw new BadRequestException(
          'Không được để trống thông tin cấu hình.',
        );
    }
    if (
      body.googleClientId !== undefined &&
      !body.googleClientId.trim().endsWith('.apps.googleusercontent.com')
    )
      throw new BadRequestException('Google Client ID không đúng định dạng.');
    if (
      body.smtpPort !== undefined &&
      (!Number.isInteger(body.smtpPort) ||
        body.smtpPort < 1 ||
        body.smtpPort > 65535)
    )
      throw new BadRequestException('Cổng SMTP không hợp lệ.');
    if (body.smtpSecure !== undefined && typeof body.smtpSecure !== 'boolean')
      throw new BadRequestException('Tùy chọn TLS SMTP không hợp lệ.');
    if (body.lowStockThreshold !== undefined && (!Number.isInteger(body.lowStockThreshold) || body.lowStockThreshold < 1 || body.lowStockThreshold > 10000))
      throw new BadRequestException('Ngưỡng tồn kho phải là số nguyên từ 1 đến 10.000.');
    if (body.vnpayEnabled !== undefined && typeof body.vnpayEnabled !== 'boolean')
      throw new BadRequestException('Trạng thái VNPay không hợp lệ.');
    if (body.vnpayTmnCode !== undefined && body.vnpayTmnCode.trim() && !/^[A-Za-z0-9]{8}$/.test(body.vnpayTmnCode.trim()))
      throw new BadRequestException('Mã Terminal ID VNPay phải gồm đúng 8 ký tự chữ hoặc số.');
    if (body.vnpayHashSecret !== undefined && body.vnpayHashSecret.length > 512)
      throw new BadRequestException('VNPay Hash Secret vượt quá độ dài cho phép.');
    const allowedPaymentUrls = new Set([
      'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
      'https://pay.vnpay.vn/vpcpay.html',
    ]);
    if (body.vnpayPaymentUrl !== undefined && !allowedPaymentUrls.has(body.vnpayPaymentUrl.trim()))
      throw new BadRequestException('URL thanh toán VNPay không thuộc môi trường Sandbox hoặc Production được hỗ trợ.');
    if (body.vnpayEnabled) {
      const current = await this.settings.vnpaySettings();
      const tmnCode = body.vnpayTmnCode?.trim() || current.tmnCode;
      const hashSecret = body.vnpayHashSecret?.trim() || current.hashSecret;
      const paymentUrl = body.vnpayPaymentUrl?.trim() || current.paymentUrl;
      const returnUrl = body.vnpayReturnUrl?.trim() || current.returnUrl;
      const ipnUrl = body.vnpayIpnUrl?.trim() || current.ipnUrl;
      if (!/^[A-Za-z0-9]{8}$/.test(tmnCode) || !hashSecret || !allowedPaymentUrls.has(paymentUrl))
        throw new BadRequestException('Cần nhập Terminal ID, Hash Secret và URL thanh toán hợp lệ trước khi bật VNPay.');
      for (const [field, value] of [['Return URL', returnUrl], ['IPN URL', ipnUrl]] as const) {
        let url: URL;
        try { url = new URL(value); } catch { throw new BadRequestException(`${field} phải là URL HTTPS công khai.`); }
        if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1'].includes(url.hostname))
          throw new BadRequestException(`${field} phải là URL HTTPS công khai để VNPay truy cập được.`);
      }
    }
  }
}
