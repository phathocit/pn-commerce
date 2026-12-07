import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';
import type { Env } from 'config/env.config';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

type Secret = { ciphertext: string; iv: string; authTag: string };
export type SmtpSettings = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
  updatedAt: Date;
};

export type IntegrationSettingsInput = {
  lowStockThreshold?: number;
  googleClientId?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPassword?: string;
  smtpFrom?: string;
  vnpayEnabled?: boolean;
  vnpayTmnCode?: string;
  vnpayHashSecret?: string;
  vnpayPaymentUrl?: string;
  vnpayReturnUrl?: string;
  vnpayIpnUrl?: string;
};

export type AiSettingsInput = {
  enabled?: boolean;
  provider?: 'openrouter';
  model?: string;
  apiKey?: string;
};

export type FacebookSettingsInput = {
  facebookPageId?: string;
  facebookPageAccessToken?: string;
  facebookAppSecret?: string;
  facebookVerifyToken?: string;
};

export type VnpaySettings = {
  enabled: boolean;
  configured: boolean;
  tmnCode: string;
  hashSecret: string;
  hashSecretSet: boolean;
  paymentUrl: string;
  returnUrl: string;
  ipnUrl: string;
};

@Injectable()
export class IntegrationSettingsService implements OnModuleInit {
  private readonly logger = new Logger(IntegrationSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private key(): Buffer {
    const value = this.config.get('TELEGRAM_CONFIG_ENCRYPTION_KEY', {
      infer: true,
    });
    if (!value) {
      throw new Error('Missing integration settings encryption key');
    }
    return Buffer.from(value, 'hex');
  }

  private encrypt(value: string): Secret {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    return {
      ciphertext: ciphertext.toString('base64'),
      iv: iv.toString('base64'),
      authTag: cipher.getAuthTag().toString('base64'),
    };
  }

  private decrypt(secret: Secret): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key(),
      Buffer.from(secret.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(secret.authTag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(secret.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  private aiConfig(settings: Awaited<ReturnType<IntegrationSettingsService['row']>>) {
    const managed = settings.aiManaged;
    const encryptedKey = settings.aiApiKeyCiphertext && settings.aiApiKeyIv && settings.aiApiKeyAuthTag
      ? this.decrypt({ ciphertext: settings.aiApiKeyCiphertext, iv: settings.aiApiKeyIv, authTag: settings.aiApiKeyAuthTag })
      : '';
    const apiKey = managed ? encryptedKey : this.config.get('OPENROUTER_API_KEY', { infer: true })?.trim() ?? '';
    const provider = managed ? settings.aiProvider : this.config.get('AI_PROVIDER', { infer: true });
    const model = managed ? settings.aiModel : this.config.get('OPENROUTER_MODEL', { infer: true })?.trim() ?? '';
    const enabled = managed ? settings.aiEnabled : provider === 'openrouter' && Boolean(apiKey && model);
    return { enabled, provider: 'openrouter' as const, model, apiKey, apiKeySet: Boolean(apiKey), managed };
  }

  async adminAiSettings() {
    const config = this.aiConfig(await this.row());
    return {
      enabled: config.enabled,
      provider: config.provider,
      model: config.model,
      apiKeySet: config.apiKeySet,
      managed: config.managed,
    };
  }

  async aiRuntimeSettings() {
    const config = this.aiConfig(await this.row());
    return { enabled: config.enabled, provider: config.provider, model: config.model, apiKey: config.apiKey };
  }

  async saveAiSettings(adminId: string, input: AiSettingsInput) {
    const current = await this.row();
    const existingKey = current.aiApiKeyCiphertext && current.aiApiKeyIv && current.aiApiKeyAuthTag
      ? this.decrypt({ ciphertext: current.aiApiKeyCiphertext, iv: current.aiApiKeyIv, authTag: current.aiApiKeyAuthTag })
      : '';
    const apiKey = input.apiKey?.trim() || existingKey || (!current.aiManaged ? this.config.get('OPENROUTER_API_KEY', { infer: true })?.trim() : '') || '';
    const model = input.model?.trim() ?? (current.aiManaged ? current.aiModel : this.config.get('OPENROUTER_MODEL', { infer: true })?.trim() ?? '');
    const enabled = input.enabled ?? (current.aiManaged ? current.aiEnabled : Boolean(apiKey && model && this.config.get('AI_PROVIDER', { infer: true }) === 'openrouter'));
    if (input.enabled !== undefined && input.enabled && (!apiKey || !model)) {
      throw new BadRequestException('Cần cấu hình API key và model trước khi bật AI.');
    }
    if (input.provider !== undefined && input.provider !== 'openrouter') {
      throw new BadRequestException('Provider hiện được hỗ trợ là OpenRouter.');
    }
    const encrypted = input.apiKey?.trim() || (!current.aiManaged ? this.config.get('OPENROUTER_API_KEY', { infer: true })?.trim() : '')
      ? this.encrypt(input.apiKey?.trim() || this.config.get('OPENROUTER_API_KEY', { infer: true })?.trim() || '')
      : null;
    const saved = await this.prisma.integrationSettings.update({
      where: { id: 'default' },
      data: {
        aiManaged: true,
        aiEnabled: enabled,
        aiProvider: 'openrouter',
        aiModel: model,
        ...(encrypted ? { aiApiKeyCiphertext: encrypted.ciphertext, aiApiKeyIv: encrypted.iv, aiApiKeyAuthTag: encrypted.authTag } : {}),
        updatedByAdminId: adminId,
      },
    });
    return {
      enabled: saved.aiEnabled,
      provider: saved.aiProvider,
      model: saved.aiModel,
      apiKeySet: Boolean(saved.aiApiKeyCiphertext),
      managed: saved.aiManaged,
    };
  }

  async testAiSettings(input: AiSettingsInput) {
    const current = await this.row();
    const savedKey = current.aiApiKeyCiphertext && current.aiApiKeyIv && current.aiApiKeyAuthTag
      ? this.decrypt({ ciphertext: current.aiApiKeyCiphertext, iv: current.aiApiKeyIv, authTag: current.aiApiKeyAuthTag })
      : '';
    const apiKey = input.apiKey?.trim() || savedKey || (!current.aiManaged ? this.config.get('OPENROUTER_API_KEY', { infer: true })?.trim() : '') || '';
    const model = input.model?.trim() || (current.aiManaged ? current.aiModel : this.config.get('OPENROUTER_MODEL', { infer: true })?.trim() || '');
    if (!apiKey || !model) throw new BadRequestException('Cần nhập API key và model để kiểm tra.');
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'PNTECH' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Trả lời ngắn: Kết nối AI thành công.' }], max_tokens: 96, reasoning: { enabled: false } }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new BadRequestException(`OpenRouter từ chối yêu cầu (HTTP ${response.status}).`);
      const payload = await response.json() as { choices?: Array<{ message?: { content?: string | null } }> };
      const message = payload.choices?.[0]?.message?.content?.trim();
      if (!message) throw new BadRequestException('OpenRouter kết nối được nhưng model không trả nội dung.');
      return { success: true, model, message: message.slice(0, 300) };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('Không kết nối được OpenRouter. Kiểm tra kết nối mạng, API key và model.');
    }
  }

  private async row() {
    const current = await this.prisma.integrationSettings.findUnique({
      where: { id: 'default' },
    });
    if (current) return current;

    const encrypted = this.encrypt(
      this.config.get('MAIL_PASSWORD', { infer: true }),
    );
    return this.prisma.integrationSettings.create({
      data: {
        id: 'default',
        googleClientId: this.config.get('GOOGLE_CLIENT_ID', { infer: true }),
        smtpHost: this.config.get('MAIL_HOST', { infer: true }),
        smtpPort: this.config.get('MAIL_PORT', { infer: true }),
        smtpSecure: this.config.get('MAIL_SECURE', { infer: true }),
        smtpUser: this.config.get('MAIL_USER', { infer: true }),
        smtpPasswordCiphertext: encrypted.ciphertext,
        smtpPasswordIv: encrypted.iv,
        smtpPasswordAuthTag: encrypted.authTag,
        smtpFrom: this.config.get('MAIL_FROM', { infer: true }),
      },
    });
  }

  async onModuleInit() {
    try {
      await this.row();
      this.logger.log('Runtime integration settings ready');
    } catch (error) {
      this.logger.error(
        'Could not initialize runtime integration settings',
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  async publicSettings() {
    const settings = await this.row();
    return { googleClientId: settings.googleClientId };
  }

  async googleClientId() {
    return (await this.row()).googleClientId;
  }

  async adminSettings() {
    const settings = await this.row();
    const vnpay = await this.vnpaySettings();
    return {
      lowStockThreshold: settings.lowStockThreshold,
      googleClientId: settings.googleClientId,
      smtpHost: settings.smtpHost,
      smtpPort: settings.smtpPort,
      smtpSecure: settings.smtpSecure,
      smtpUser: settings.smtpUser,
      smtpFrom: settings.smtpFrom,
      smtpPasswordSet: Boolean(settings.smtpPasswordCiphertext),
      smtpVerifiedAt: settings.smtpVerifiedAt,
      vnpayEnabled: vnpay.enabled,
      vnpayConfigured: vnpay.configured,
      vnpayTmnCode: vnpay.tmnCode,
      vnpayHashSecretSet: vnpay.hashSecretSet,
      vnpayPaymentUrl: vnpay.paymentUrl,
      vnpayReturnUrl: vnpay.returnUrl,
      vnpayIpnUrl: vnpay.ipnUrl,
      ...(await this.facebookAdminFields()),
      updatedAt: settings.updatedAt,
    };
  }

  private async facebookAdminFields() {
    const settings = await this.row();
    return {
      facebookEnabled: settings.facebookEnabled,
      facebookConfigured: Boolean(
        settings.facebookPageId &&
        settings.facebookPageTokenCiphertext &&
        settings.facebookAppSecretCiphertext &&
        settings.facebookVerifyTokenCiphertext,
      ),
      facebookPageId: settings.facebookPageId ?? "",
      facebookPageName: settings.facebookPageName,
      facebookPageAccessTokenSet: Boolean(settings.facebookPageTokenCiphertext),
      facebookAppSecretSet: Boolean(settings.facebookAppSecretCiphertext),
      facebookVerifyTokenSet: Boolean(settings.facebookVerifyTokenCiphertext),
      facebookVerifiedAt: settings.facebookVerifiedAt,
      facebookWebhookVerifiedAt: settings.facebookWebhookVerifiedAt,
    };
  }

  async testFacebook(input: FacebookSettingsInput) {
    const settings = await this.row();
    const pageId = input.facebookPageId?.trim() || settings.facebookPageId || "";
    const pageAccessToken = input.facebookPageAccessToken?.trim() ||
      (settings.facebookPageTokenCiphertext && settings.facebookPageTokenIv && settings.facebookPageTokenAuthTag
        ? this.decrypt({ ciphertext: settings.facebookPageTokenCiphertext, iv: settings.facebookPageTokenIv, authTag: settings.facebookPageTokenAuthTag })
        : "");

    if (!/^\d{5,30}$/.test(pageId)) {
      throw new BadRequestException("Page ID phải là chuỗi chữ số của Facebook Page.");
    }
    if (!pageAccessToken) {
      throw new BadRequestException("Hãy nhập Page Access Token trước khi kiểm tra.");
    }

    const version = this.config.get("META_GRAPH_API_VERSION", { infer: true });
    const url = new URL(`https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}`);
    url.searchParams.set("fields", "id,name");
    url.searchParams.set("access_token", pageAccessToken);

    let response: Response;
    let body: { id?: string; name?: string; error?: { message?: string } };
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      body = await response.json() as typeof body;
    } catch {
      throw new BadRequestException("Không kết nối được Meta Graph API. Hãy thử lại sau.");
    }

    if (!response.ok || body.id !== pageId) {
      const errorText = body.error?.message?.toLowerCase() ?? "";
      const message = errorText.includes("access token") || errorText.includes("permission")
        ? "Page Access Token không hợp lệ, hết hạn hoặc thiếu quyền truy cập Page."
        : "Không xác thực được Page ID và Page Access Token. Hãy kiểm tra lại thông tin.";
      throw new BadRequestException(message);
    }

    return {
      success: true,
      pageId: body.id,
      pageName: body.name ?? null,
      message: `Đã xác thực Page${body.name ? `: ${body.name}` : ""}. Hãy lưu cấu hình để tiếp tục.`,
    };
  }

  async saveFacebook(adminId: string, input: FacebookSettingsInput) {
    const settings = await this.row();
    const verified = await this.testFacebook(input);
    const appSecret = input.facebookAppSecret?.trim() ||
      (settings.facebookAppSecretCiphertext && settings.facebookAppSecretIv && settings.facebookAppSecretAuthTag
        ? this.decrypt({ ciphertext: settings.facebookAppSecretCiphertext, iv: settings.facebookAppSecretIv, authTag: settings.facebookAppSecretAuthTag })
        : "");
    const verifyToken = input.facebookVerifyToken?.trim() ||
      (settings.facebookVerifyTokenCiphertext && settings.facebookVerifyTokenIv && settings.facebookVerifyTokenAuthTag
        ? this.decrypt({ ciphertext: settings.facebookVerifyTokenCiphertext, iv: settings.facebookVerifyTokenIv, authTag: settings.facebookVerifyTokenAuthTag })
        : "");

    if (!appSecret || appSecret.length < 12) {
      throw new BadRequestException("App Secret chưa hợp lệ. Hãy nhập App Secret trong Meta App Settings → Basic.");
    }
    if (!verifyToken || verifyToken.length < 16) {
      throw new BadRequestException("Verify Token phải có ít nhất 16 ký tự. Hãy tạo một chuỗi ngẫu nhiên riêng cho webhook.");
    }

    const pageToken = input.facebookPageAccessToken?.trim() ||
      (settings.facebookPageTokenCiphertext && settings.facebookPageTokenIv && settings.facebookPageTokenAuthTag
        ? this.decrypt({ ciphertext: settings.facebookPageTokenCiphertext, iv: settings.facebookPageTokenIv, authTag: settings.facebookPageTokenAuthTag })
        : "");
    const encryptedPageToken = this.encrypt(pageToken);
    const encryptedAppSecret = this.encrypt(appSecret);
    const encryptedVerifyToken = this.encrypt(verifyToken);
    const saved = await this.prisma.integrationSettings.update({
      where: { id: "default" },
      data: {
        facebookEnabled: true,
        facebookPageId: verified.pageId,
        facebookPageName: verified.pageName,
        facebookPageTokenCiphertext: encryptedPageToken.ciphertext,
        facebookPageTokenIv: encryptedPageToken.iv,
        facebookPageTokenAuthTag: encryptedPageToken.authTag,
        facebookAppSecretCiphertext: encryptedAppSecret.ciphertext,
        facebookAppSecretIv: encryptedAppSecret.iv,
        facebookAppSecretAuthTag: encryptedAppSecret.authTag,
        facebookVerifyTokenCiphertext: encryptedVerifyToken.ciphertext,
        facebookVerifyTokenIv: encryptedVerifyToken.iv,
        facebookVerifyTokenAuthTag: encryptedVerifyToken.authTag,
        facebookVerifiedAt: new Date(),
        facebookWebhookVerifiedAt: null,
        updatedByAdminId: adminId,
      },
    });

    return {
      ...(await this.facebookAdminFields()),
      updatedAt: saved.updatedAt,
    };
  }

  async disconnectFacebook(adminId: string) {
    const saved = await this.prisma.integrationSettings.update({
      where: { id: "default" },
      data: {
        facebookEnabled: false,
        facebookPageId: null,
        facebookPageName: null,
        facebookPageTokenCiphertext: null,
        facebookPageTokenIv: null,
        facebookPageTokenAuthTag: null,
        facebookAppSecretCiphertext: null,
        facebookAppSecretIv: null,
        facebookAppSecretAuthTag: null,
        facebookVerifyTokenCiphertext: null,
        facebookVerifyTokenIv: null,
        facebookVerifyTokenAuthTag: null,
        facebookVerifiedAt: null,
        facebookWebhookVerifiedAt: null,
        updatedByAdminId: adminId,
      },
    });
    return { ...(await this.facebookAdminFields()), updatedAt: saved.updatedAt };
  }

  async verifyFacebookWebhook(token: string | undefined) {
    if (!token) return false;
    const settings = await this.row();
    if (!settings.facebookEnabled || !settings.facebookVerifyTokenCiphertext ||
      !settings.facebookVerifyTokenIv || !settings.facebookVerifyTokenAuthTag)
      return false;
    const expected = this.decrypt({
      ciphertext: settings.facebookVerifyTokenCiphertext,
      iv: settings.facebookVerifyTokenIv,
      authTag: settings.facebookVerifyTokenAuthTag,
    });
    const left = Buffer.from(token);
    const right = Buffer.from(expected);
    return left.length === right.length && timingSafeEqual(left, right);
  }

  async verifyFacebookWebhookSignature(rawBody: Buffer, signature: string | undefined) {
    if (!signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
    const settings = await this.row();
    if (!settings.facebookEnabled || !settings.facebookAppSecretCiphertext ||
      !settings.facebookAppSecretIv || !settings.facebookAppSecretAuthTag)
      return false;
    const secret = this.decrypt({
      ciphertext: settings.facebookAppSecretCiphertext,
      iv: settings.facebookAppSecretIv,
      authTag: settings.facebookAppSecretAuthTag,
    });
    const expected = createHmac('sha256', secret).update(rawBody).digest();
    const received = Buffer.from(signature.slice('sha256='.length), 'hex');
    return received.length === expected.length && timingSafeEqual(received, expected);
  }

  async facebookWebhookPageId() {
    const settings = await this.row();
    return settings.facebookEnabled ? settings.facebookPageId : null;
  }

  async facebookRuntimeSettings() {
    const settings = await this.row();
    if (!settings.facebookEnabled || !settings.facebookPageId ||
      !settings.facebookPageTokenCiphertext || !settings.facebookPageTokenIv ||
      !settings.facebookPageTokenAuthTag)
      return null;
    return {
      pageId: settings.facebookPageId,
      pageAccessToken: this.decrypt({
        ciphertext: settings.facebookPageTokenCiphertext,
        iv: settings.facebookPageTokenIv,
        authTag: settings.facebookPageTokenAuthTag,
      }),
    };
  }

  async markFacebookWebhookVerified() {
    const settings = await this.row();
    if (!settings.facebookEnabled) return;
    await this.prisma.integrationSettings.update({
      where: { id: 'default' },
      data: { facebookWebhookVerifiedAt: new Date() },
    });
  }

  async vnpaySettings(): Promise<VnpaySettings> {
    const settings = await this.row();
    const envTmnCode = this.config.get('VNPAY_TMN_CODE', { infer: true }) ?? '';
    const envHashSecret = this.config.get('VNPAY_HASH_SECRET', { infer: true }) ?? '';
    const envPaymentUrl = this.config.get('VNPAY_PAYMENT_URL', { infer: true }) ?? 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
    const envReturnUrl = this.config.get('VNPAY_RETURN_URL', { infer: true }) ?? '';
    const envIpnUrl = this.config.get('VNPAY_IPN_URL', { infer: true }) ?? '';
    const managed = settings.vnpayManaged;
    const tmnCode = managed ? settings.vnpayTmnCode : envTmnCode;
    const hashSecret = managed
      ? settings.vnpayHashSecretCiphertext && settings.vnpayHashSecretIv && settings.vnpayHashSecretAuthTag
        ? this.decrypt({ ciphertext: settings.vnpayHashSecretCiphertext, iv: settings.vnpayHashSecretIv, authTag: settings.vnpayHashSecretAuthTag })
        : ''
      : envHashSecret;
    const paymentUrl = managed ? settings.vnpayPaymentUrl : envPaymentUrl;
    const returnUrl = managed ? settings.vnpayReturnUrl : envReturnUrl;
    const ipnUrl = managed ? settings.vnpayIpnUrl : envIpnUrl;
    const configured = Boolean(tmnCode && hashSecret && paymentUrl && returnUrl && ipnUrl);
    return {
      enabled: managed ? settings.vnpayEnabled : configured,
      configured,
      tmnCode,
      hashSecret,
      hashSecretSet: Boolean(hashSecret),
      paymentUrl,
      returnUrl,
      ipnUrl,
    };
  }

  async smtpSettings(): Promise<SmtpSettings> {
    const settings = await this.row();
    return {
      host: settings.smtpHost,
      port: settings.smtpPort,
      secure: settings.smtpSecure,
      user: settings.smtpUser,
      password: this.decrypt({
        ciphertext: settings.smtpPasswordCiphertext,
        iv: settings.smtpPasswordIv,
        authTag: settings.smtpPasswordAuthTag,
      }),
      from: settings.smtpFrom,
      updatedAt: settings.updatedAt,
    };
  }

  private async candidate(input: IntegrationSettingsInput, saved?: SmtpSettings) {
    const current = saved ?? await this.smtpSettings();
    return {
      host: input.smtpHost?.trim() || current.host,
      port: input.smtpPort ?? current.port,
      secure: input.smtpSecure ?? current.secure,
      user: input.smtpUser?.trim() || current.user,
      password: input.smtpPassword?.trim() || current.password,
      from: input.smtpFrom?.trim() || current.from,
    };
  }

  async testSmtp(input: IntegrationSettingsInput) {
    const current = await this.smtpSettings();
    const config = await this.candidate(input, current);
    await this.verifySmtp(config);
    const matchesSaved = config.host === current.host && config.port === current.port &&
      config.secure === current.secure && config.user === current.user &&
      config.password === current.password && config.from === current.from;
    let verifiedAt: Date | null = null;
    if (matchesSaved) {
      const checkedAt = new Date();
      const result = await this.prisma.integrationSettings.updateMany({
        where: { id: 'default', updatedAt: current.updatedAt },
        data: { smtpVerifiedAt: checkedAt },
      });
      if (result.count) verifiedAt = checkedAt;
    }
    return { success: true, message: 'Kết nối SMTP thành công.', verifiedAt };
  }

  private async verifySmtp(config: Pick<SmtpSettings, 'host' | 'port' | 'secure' | 'user' | 'password'>) {
    try {
      await nodemailer
        .createTransport({
          host: config.host,
          port: config.port,
          secure: config.secure,
          auth: { user: config.user, pass: config.password },
        })
        .verify();
    } catch {
      throw new BadRequestException(
        'Không thể kết nối SMTP. Hãy kiểm tra máy chủ, cổng, TLS và thông tin mailbox.',
      );
    }
  }

  async save(adminId: string, input: IntegrationSettingsInput) {
    const current = await this.row();
    const smtp = await this.candidate(input);
    const smtpChanged = input.smtpHost !== undefined || input.smtpPort !== undefined ||
      input.smtpSecure !== undefined || input.smtpUser !== undefined ||
      input.smtpPassword !== undefined || input.smtpFrom !== undefined;
    if (smtpChanged) await this.verifySmtp(smtp);
    const vnpay = await this.vnpaySettings();
    const encrypted = input.smtpPassword?.trim()
      ? this.encrypt(input.smtpPassword.trim())
      : {
          ciphertext: current.smtpPasswordCiphertext,
          iv: current.smtpPasswordIv,
          authTag: current.smtpPasswordAuthTag,
        };
    const nextVnpaySecret = input.vnpayHashSecret?.trim() || vnpay.hashSecret;
    const encryptedVnpay = nextVnpaySecret ? this.encrypt(nextVnpaySecret) : null;

    const saved = await this.prisma.integrationSettings.update({
      where: { id: 'default' },
      data: {
        lowStockThreshold: input.lowStockThreshold ?? current.lowStockThreshold,
        googleClientId: input.googleClientId?.trim() || current.googleClientId,
        smtpHost: smtp.host,
        smtpPort: smtp.port,
        smtpSecure: smtp.secure,
        smtpUser: smtp.user,
        smtpFrom: smtp.from,
        ...(smtpChanged ? { smtpVerifiedAt: new Date() } : {}),
        smtpPasswordCiphertext: encrypted.ciphertext,
        smtpPasswordIv: encrypted.iv,
        smtpPasswordAuthTag: encrypted.authTag,
        ...(input.vnpayEnabled !== undefined || input.vnpayTmnCode !== undefined || input.vnpayHashSecret !== undefined || input.vnpayPaymentUrl !== undefined || input.vnpayReturnUrl !== undefined || input.vnpayIpnUrl !== undefined
          ? {
              vnpayManaged: true,
              vnpayEnabled: input.vnpayEnabled ?? vnpay.enabled,
              vnpayTmnCode: input.vnpayTmnCode?.trim() ?? vnpay.tmnCode,
              vnpayHashSecretCiphertext: encryptedVnpay?.ciphertext ?? null,
              vnpayHashSecretIv: encryptedVnpay?.iv ?? null,
              vnpayHashSecretAuthTag: encryptedVnpay?.authTag ?? null,
              vnpayPaymentUrl: input.vnpayPaymentUrl?.trim() ?? vnpay.paymentUrl,
              vnpayReturnUrl: input.vnpayReturnUrl?.trim() ?? vnpay.returnUrl,
              vnpayIpnUrl: input.vnpayIpnUrl?.trim() ?? vnpay.ipnUrl,
            }
          : {}),
        updatedByAdminId: adminId,
      },
    });
    return {
      lowStockThreshold: saved.lowStockThreshold,
      googleClientId: saved.googleClientId,
      smtpHost: saved.smtpHost,
      smtpPort: saved.smtpPort,
      smtpSecure: saved.smtpSecure,
      smtpUser: saved.smtpUser,
      smtpFrom: saved.smtpFrom,
      smtpPasswordSet: Boolean(saved.smtpPasswordCiphertext),
      smtpVerifiedAt: saved.smtpVerifiedAt,
      ...(await this.adminVnpayFields()),
      updatedAt: saved.updatedAt,
    };
  }

  private async adminVnpayFields() {
    const vnpay = await this.vnpaySettings();
    return {
      vnpayEnabled: vnpay.enabled,
      vnpayConfigured: vnpay.configured,
      vnpayTmnCode: vnpay.tmnCode,
      vnpayHashSecretSet: vnpay.hashSecretSet,
      vnpayPaymentUrl: vnpay.paymentUrl,
      vnpayReturnUrl: vnpay.returnUrl,
      vnpayIpnUrl: vnpay.ipnUrl,
    };
  }
}
