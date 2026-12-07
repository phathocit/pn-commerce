import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import nodemailer from 'nodemailer';
import { IntegrationSettingsService } from './integration-settings.service';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

describe('IntegrationSettingsService', () => {
  const row = {
    id: 'default',
    googleClientId: 'old.apps.googleusercontent.com',
    smtpHost: 'mail.example.com',
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: 'mailer@example.com',
    smtpPasswordCiphertext: 'old-cipher',
    smtpPasswordIv: 'old-iv',
    smtpPasswordAuthTag: 'old-tag',
    smtpFrom: 'PNTECH <mailer@example.com>',
    smtpVerifiedAt: null as Date | null,
    vnpayManaged: false,
    vnpayEnabled: false,
    vnpayTmnCode: '',
    vnpayHashSecretCiphertext: null,
    vnpayHashSecretIv: null,
    vnpayHashSecretAuthTag: null,
    vnpayPaymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    vnpayReturnUrl: '',
    vnpayIpnUrl: '',
    facebookEnabled: false,
    facebookPageId: null as string | null,
    facebookPageName: null as string | null,
    facebookPageTokenCiphertext: null as string | null,
    facebookPageTokenIv: null as string | null,
    facebookPageTokenAuthTag: null as string | null,
    facebookAppSecretCiphertext: null as string | null,
    facebookAppSecretIv: null as string | null,
    facebookAppSecretAuthTag: null as string | null,
    facebookVerifyTokenCiphertext: null as string | null,
    facebookVerifyTokenIv: null as string | null,
    facebookVerifyTokenAuthTag: null as string | null,
    facebookVerifiedAt: null as Date | null,
    facebookWebhookVerifiedAt: null as Date | null,
    updatedByAdminId: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };

  let stored: typeof row;
  let service: IntegrationSettingsService;

  beforeEach(() => {
    stored = { ...row };
    const prisma = {
      integrationSettings: {
        findUnique: jest.fn(() => Promise.resolve(stored)),
        update: jest.fn(({ data }: { data: Partial<typeof row> }) => {
          stored = { ...stored, ...data, updatedAt: new Date(1) };
          return Promise.resolve(stored);
        }),
        updateMany: jest.fn(({ where, data }: { where: { updatedAt: Date }; data: Partial<typeof row> }) => {
          if (stored.updatedAt.getTime() !== where.updatedAt.getTime()) return Promise.resolve({ count: 0 });
          stored = { ...stored, ...data, updatedAt: new Date(1) };
          return Promise.resolve({ count: 1 });
        }),
      },
    };
    const config = {
      get: jest.fn((key: string) => key === 'TELEGRAM_CONFIG_ENCRYPTION_KEY' ? 'a'.repeat(64) : key === 'META_GRAPH_API_VERSION' ? 'v26.0' : undefined),
    };
    service = new IntegrationSettingsService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('encrypts a saved SMTP password and never returns it in admin settings', async () => {
    jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ verify: jest.fn().mockResolvedValue(true) } as never);
    const smtpSettings = jest.spyOn(service, 'smtpSettings').mockResolvedValue({
      host: row.smtpHost,
      port: row.smtpPort,
      secure: row.smtpSecure,
      user: row.smtpUser,
      password: 'previous-secret',
      from: row.smtpFrom,
      updatedAt: row.updatedAt,
    });
    const result = await service.save('admin-1', {
      smtpPassword: 'a-new-mailbox-secret',
    });
    smtpSettings.mockRestore();

    expect(stored.smtpPasswordCiphertext).not.toContain('a-new-mailbox-secret');
    expect(result).not.toHaveProperty('smtpPassword');
    expect(result.smtpPasswordSet).toBe(true);
    expect(result.smtpVerifiedAt).toEqual(expect.any(Date));
    expect((await service.adminSettings()).smtpVerifiedAt).toEqual(result.smtpVerifiedAt);
    await expect(service.smtpSettings()).resolves.toMatchObject({
      password: 'a-new-mailbox-secret',
    });
  });

  it('marks only the saved SMTP configuration as verified', async () => {
    jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ verify: jest.fn().mockResolvedValue(true) } as never);
    const encrypted = (service as never as { encrypt(value: string): { ciphertext: string; iv: string; authTag: string } }).encrypt('saved-secret');
    stored = { ...stored, smtpPasswordCiphertext: encrypted.ciphertext, smtpPasswordIv: encrypted.iv, smtpPasswordAuthTag: encrypted.authTag };

    const draftResult = await service.testSmtp({ smtpHost: 'new.example.com' });
    expect(draftResult.verifiedAt).toBeNull();
    expect((await service.adminSettings()).smtpVerifiedAt).toBeNull();

    const savedResult = await service.testSmtp({});
    expect(savedResult.verifiedAt).toEqual(expect.any(Date));
    expect((await service.adminSettings()).smtpVerifiedAt).toEqual(savedResult.verifiedAt);
  });

  it('exposes only the public Google client ID publicly', async () => {
    await expect(service.publicSettings()).resolves.toEqual({
      googleClientId: 'old.apps.googleusercontent.com',
    });
  });

  it('encrypts the VNPay secret and never exposes it in admin settings', async () => {
    jest.spyOn(service, 'smtpSettings').mockResolvedValue({
      host: row.smtpHost,
      port: row.smtpPort,
      secure: row.smtpSecure,
      user: row.smtpUser,
      password: 'previous-secret',
      from: row.smtpFrom,
      updatedAt: row.updatedAt,
    });
    const result = await service.save('admin-1', {
      vnpayEnabled: false,
      vnpayTmnCode: '8XHVL5V4',
      vnpayHashSecret: 'sandbox-private-secret',
      vnpayPaymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
      vnpayReturnUrl: 'https://shop.example.test/thanh-toan/ket-qua/',
      vnpayIpnUrl: 'https://shop.example.test/api/v1/payments/vnpay/ipn',
    });

    expect(stored.vnpayHashSecretCiphertext).not.toContain('sandbox-private-secret');
    expect(result).not.toHaveProperty('vnpayHashSecret');
    expect(result.vnpayHashSecretSet).toBe(true);
    await expect(service.vnpaySettings()).resolves.toMatchObject({
      tmnCode: '8XHVL5V4',
      hashSecret: 'sandbox-private-secret',
      enabled: false,
    });
  });

  it('tests and encrypts Facebook Messenger credentials without exposing secrets', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ id: '1380498341810507', name: 'PNTECH Test Page' }),
    } as Response);

    const result = await service.saveFacebook('admin-1', {
      facebookPageId: '1380498341810507',
      facebookPageAccessToken: 'page-access-secret',
      facebookAppSecret: 'facebook-app-secret',
      facebookVerifyToken: 'a-long-random-webhook-verify-token',
    });

    expect(result).toMatchObject({
      facebookEnabled: true,
      facebookConfigured: true,
      facebookPageId: '1380498341810507',
      facebookPageName: 'PNTECH Test Page',
      facebookPageAccessTokenSet: true,
      facebookAppSecretSet: true,
      facebookVerifyTokenSet: true,
    });
    expect(stored.facebookPageTokenCiphertext).not.toContain('page-access-secret');
    expect(stored.facebookAppSecretCiphertext).not.toContain('facebook-app-secret');
    expect(stored.facebookVerifyTokenCiphertext).not.toContain('a-long-random-webhook-verify-token');
    expect(await service.adminSettings()).not.toHaveProperty('facebookAppSecret');
    expect(await service.adminSettings()).not.toHaveProperty('facebookPageAccessToken');
  });

  it('verifies Meta webhook challenge and authenticates raw callback signatures', async () => {
    const encrypt = (service as never as { encrypt(value: string): { ciphertext: string; iv: string; authTag: string } }).encrypt.bind(service);
    const appSecret = encrypt('facebook-app-secret');
    const verifyToken = encrypt('a-long-random-webhook-verify-token');
    stored = {
      ...stored,
      facebookEnabled: true,
      facebookPageId: '1380498341810507',
      facebookAppSecretCiphertext: appSecret.ciphertext,
      facebookAppSecretIv: appSecret.iv,
      facebookAppSecretAuthTag: appSecret.authTag,
      facebookVerifyTokenCiphertext: verifyToken.ciphertext,
      facebookVerifyTokenIv: verifyToken.iv,
      facebookVerifyTokenAuthTag: verifyToken.authTag,
    };
    const rawBody = Buffer.from('{"object":"page"}');
    const signature = `sha256=${createHmac('sha256', 'facebook-app-secret').update(rawBody).digest('hex')}`;

    await expect(service.verifyFacebookWebhook('a-long-random-webhook-verify-token')).resolves.toBe(true);
    await expect(service.verifyFacebookWebhook('wrong-token')).resolves.toBe(false);
    await expect(service.verifyFacebookWebhookSignature(rawBody, signature)).resolves.toBe(true);
    await expect(service.verifyFacebookWebhookSignature(rawBody, 'sha256=bad')).resolves.toBe(false);
  });
});
