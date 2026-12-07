import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { IntegrationSettingsService } from '../integrations/integration-settings.service';

export type VnpayParams = Record<string, string | undefined>;
type QueryDrResponse = Record<string, string | undefined>;

@Injectable()
export class VnpayService {
  constructor(private readonly integrationSettings: IntegrationSettingsService) {}

  async isConfigured(): Promise<boolean> {
    const settings = await this.integrationSettings.vnpaySettings();
    return settings.enabled && settings.configured;
  }

  async createPaymentUrl(input: {
    paymentId: string;
    orderCode: string;
    amount: number;
    clientIp: string;
    expiresAt: Date;
    createdAt: Date;
  }): Promise<string> {
    const { tmnCode, hashSecret, returnUrl, paymentUrl } = await this.getConfiguration();
    const params: Record<string, string> = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: tmnCode,
      vnp_Amount: String(Math.round(input.amount * 100)),
      vnp_CurrCode: 'VND',
      vnp_TxnRef: input.paymentId,
      vnp_OrderInfo: `Thanh toan don hang ${input.orderCode}`,
      vnp_OrderType: 'other',
      vnp_Locale: 'vn',
      vnp_ReturnUrl: returnUrl,
      vnp_IpAddr: this.normalizeIp(input.clientIp),
      vnp_CreateDate: this.formatVnpDate(input.createdAt),
      vnp_ExpireDate: this.formatVnpDate(input.expiresAt),
    };
    return `${paymentUrl}?${this.signParams(params, hashSecret)}`;
  }

  async verifyCallback(params: VnpayParams): Promise<boolean> {
    const secureHash = params.vnp_SecureHash;
    const { hashSecret: secret } = await this.getConfiguration(false);
    if (!secureHash || !secret || !/^[a-fA-F0-9]{128}$/.test(secureHash)) return false;

    const signed = this.signParams(
      Object.fromEntries(
        Object.entries(params).filter(
          ([key, value]) =>
            key.startsWith('vnp_') &&
            key !== 'vnp_SecureHash' &&
            key !== 'vnp_SecureHashType' &&
            typeof value === 'string' &&
            value.length > 0,
        ),
      ) as Record<string, string>,
      secret,
    );
    const expected = signed.split('&').at(-1)?.split('=')[1];
    if (!expected) return false;
    const actualBuffer = Buffer.from(secureHash.toLowerCase(), 'hex');
    const expectedBuffer = Buffer.from(expected, 'hex');
    return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
  }

  async matchesMerchant(params: VnpayParams): Promise<boolean> {
    const { tmnCode } = await this.getConfiguration(false);
    return params.vnp_TmnCode === tmnCode;
  }

  async queryTransaction(input: {
    paymentId: string;
    orderCode: string;
    amount: number;
    createdAt: Date;
  }) {
    const { tmnCode, hashSecret, paymentUrl } = await this.getConfiguration(false);
    if (!paymentUrl || !/^https:\/\/(sandbox\.vnpayment\.vn|merchant\.vnpay\.vn)\//.test(paymentUrl)) {
      throw new ServiceUnavailableException('Địa chỉ thanh toán VNPay chưa hợp lệ để đối soát.');
    }
    const serverIp = process.env.VNPAY_SERVER_IP?.trim();
    if (!serverIp || isIP(serverIp) === 0) {
      throw new ServiceUnavailableException('Chưa cấu hình VNPAY_SERVER_IP là IP của máy chủ backend.');
    }
    const request: Record<string, string> = {
      vnp_RequestId: randomBytes(16).toString('hex'),
      vnp_Version: '2.1.0',
      vnp_Command: 'querydr',
      vnp_TmnCode: tmnCode,
      vnp_TxnRef: input.paymentId,
      vnp_OrderInfo: `Truy van giao dich ${input.orderCode}`,
      vnp_TransactionDate: this.formatVnpDate(input.createdAt),
      vnp_CreateDate: this.formatVnpDate(new Date()),
      vnp_IpAddr: serverIp,
    };
    const signatureData = [
      request.vnp_RequestId,
      request.vnp_Version,
      request.vnp_Command,
      request.vnp_TmnCode,
      request.vnp_TxnRef,
      request.vnp_TransactionDate,
      request.vnp_CreateDate,
      request.vnp_IpAddr,
      request.vnp_OrderInfo,
    ].join('|');
    request.vnp_SecureHash = createHmac('sha512', hashSecret)
      .update(signatureData, 'utf8')
      .digest('hex');

    const endpoint = paymentUrl.includes('sandbox.vnpayment.vn')
      ? 'https://sandbox.vnpayment.vn/merchant_webapi/api/transaction'
      : 'https://merchant.vnpay.vn/merchant_webapi/api/transaction';
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new ServiceUnavailableException('Không kết nối được API đối soát VNPay.');
    const result = (await response.json()) as QueryDrResponse;
    if (!this.verifyQueryResponse(result, hashSecret)) {
      throw new ServiceUnavailableException('Chữ ký phản hồi đối soát VNPay không hợp lệ.');
    }
    if (result.vnp_TmnCode !== tmnCode || result.vnp_TxnRef !== input.paymentId) {
      throw new ServiceUnavailableException('Phản hồi đối soát không khớp giao dịch của đơn hàng.');
    }
    if (result.vnp_ResponseCode !== '00') {
      throw new ServiceUnavailableException(`VNPay chưa trả được kết quả giao dịch (${result.vnp_ResponseCode ?? 'không rõ'}): ${result.vnp_Message ?? 'Vui lòng kiểm tra trên Merchant.'}`);
    }
    if (!this.amountMatches(input.amount, result.vnp_Amount)) {
      throw new ServiceUnavailableException('Số tiền phản hồi từ VNPay không khớp đơn hàng.');
    }
    return {
      transactionStatus: result.vnp_TransactionStatus ?? '',
      responseCode: result.vnp_ResponseCode,
      transactionNo: result.vnp_TransactionNo ?? null,
      message: result.vnp_Message ?? '',
      amount: result.vnp_Amount ?? '',
      payDate: result.vnp_PayDate ?? null,
    };
  }

  private verifyQueryResponse(response: QueryDrResponse, secret: string) {
    const signature = response.vnp_SecureHash;
    if (!signature || !/^[a-fA-F0-9]{128}$/.test(signature)) return false;
    const values = [
      response.vnp_ResponseId,
      response.vnp_Command,
      response.vnp_ResponseCode,
      response.vnp_Message,
      response.vnp_TmnCode,
      response.vnp_TxnRef,
      response.vnp_Amount,
      response.vnp_BankCode,
      response.vnp_PayDate ?? '',
      response.vnp_TransactionNo,
      response.vnp_TransactionType,
      response.vnp_TransactionStatus,
      response.vnp_OrderInfo,
      response.vnp_PromotionCode ?? '',
      response.vnp_PromotionAmount ?? '',
    ];
    if (values.some((value) => value === undefined)) return false;
    const expected = createHmac('sha512', secret)
      .update((values as string[]).join('|'), 'utf8')
      .digest('hex');
    const actualBuffer = Buffer.from(signature.toLowerCase(), 'hex');
    const expectedBuffer = Buffer.from(expected, 'hex');
    return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
  }

  private amountMatches(amount: number, responseAmount?: string) {
    return Boolean(responseAmount && /^\d+$/.test(responseAmount) && BigInt(responseAmount) === BigInt(Math.round(amount * 100)));
  }

  private signParams(params: Record<string, string>, secret: string): string {
    const canonical = Object.keys(params)
      .sort()
      .map((key) => `${this.encode(key)}=${this.encode(params[key])}`)
      .join('&');
    const signature = createHmac('sha512', secret).update(canonical, 'utf8').digest('hex');
    return `${canonical}&vnp_SecureHash=${signature}`;
  }

  private async getConfiguration(requireEnabled = true) {
    const settings = await this.integrationSettings.vnpaySettings();
    const missingPaymentSettings =
      requireEnabled &&
      (!settings.returnUrl || !settings.ipnUrl || !settings.paymentUrl || !settings.enabled);
    if (!settings.tmnCode || !settings.hashSecret || missingPaymentSettings) {
      throw new ServiceUnavailableException('Thanh toán VNPay chưa được cấu hình đầy đủ.');
    }
    return {
      tmnCode: settings.tmnCode,
      hashSecret: settings.hashSecret,
      returnUrl: settings.returnUrl,
      ipnUrl: settings.ipnUrl,
      paymentUrl: settings.paymentUrl,
    };
  }

  private encode(value: string): string {
    return encodeURIComponent(value)
      .replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
      .replace(/%20/g, '+');
  }

  private formatVnpDate(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
  }

  private normalizeIp(ip: string): string {
    const value = ip.split(',')[0].trim().replace(/^::ffff:/i, '');
    return value && value.length <= 45 ? value : '127.0.0.1';
  }
}
