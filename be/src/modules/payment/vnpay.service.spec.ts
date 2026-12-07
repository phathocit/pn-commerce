import { createHmac } from 'node:crypto';
import { VnpayService } from './vnpay.service';

const configValues: Record<string, string> = {
  VNPAY_TMN_CODE: 'TESTMERCHANT',
  VNPAY_HASH_SECRET: 'a'.repeat(32),
  VNPAY_RETURN_URL: 'https://shop.example.test/thanh-toan/ket-qua/',
  VNPAY_IPN_URL: 'https://shop.example.test/api/v1/payments/vnpay/ipn',
};

function service(values = configValues) {
  return new VnpayService({
    vnpaySettings: async () => ({
      enabled: Boolean(values.VNPAY_TMN_CODE && values.VNPAY_HASH_SECRET && values.VNPAY_RETURN_URL && values.VNPAY_IPN_URL),
      configured: Boolean(values.VNPAY_TMN_CODE && values.VNPAY_HASH_SECRET && values.VNPAY_RETURN_URL && values.VNPAY_IPN_URL),
      tmnCode: values.VNPAY_TMN_CODE ?? '',
      hashSecret: values.VNPAY_HASH_SECRET ?? '',
      hashSecretSet: Boolean(values.VNPAY_HASH_SECRET),
      paymentUrl: values.VNPAY_PAYMENT_URL ?? 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
      returnUrl: values.VNPAY_RETURN_URL ?? '',
      ipnUrl: values.VNPAY_IPN_URL ?? '',
    }),
  } as never);
}

describe('VnpayService', () => {
  it('creates a signed sandbox URL and verifies its callback parameters', async () => {
    const vnpay = service();
    const url = await vnpay.createPaymentUrl({
      paymentId: 'pay_123',
      orderCode: 'VNX-ORDER-123',
      amount: 125000,
      clientIp: '192.0.2.10',
      expiresAt: new Date('2026-10-01T12:15:00+07:00'),
      createdAt: new Date('2026-10-01T05:00:00Z'),
    });
    const parsed = new URL(url);
    const params = Object.fromEntries(parsed.searchParams.entries());

    expect(parsed.hostname).toBe('sandbox.vnpayment.vn');
    expect(params.vnp_Amount).toBe('12500000');
    expect(params.vnp_TxnRef).toBe('pay_123');
    expect(params.vnp_TmnCode).toBe('TESTMERCHANT');
    expect(await vnpay.verifyCallback(params)).toBe(true);
    expect(await vnpay.matchesMerchant(params)).toBe(true);
  });

  it('rejects modified parameters and is disabled when credentials are incomplete', async () => {
    const vnpay = service();
    const url = await vnpay.createPaymentUrl({
      paymentId: 'pay_123',
      orderCode: 'VNX-ORDER-123',
      amount: 125000,
      clientIp: '127.0.0.1',
      expiresAt: new Date('2026-10-01T12:15:00+07:00'),
      createdAt: new Date('2026-10-01T05:00:00Z'),
    });
    const params = Object.fromEntries(new URL(url).searchParams.entries());
    params.vnp_Amount = '1';
    expect(await vnpay.verifyCallback(params)).toBe(false);
    expect(await service({ VNPAY_TMN_CODE: 'TESTMERCHANT' }).isConfigured()).toBe(false);
  });

  it('can verify signed returns and IPNs even when a browser callback URL is missing', async () => {
    const full = service();
    const url = await full.createPaymentUrl({
      paymentId: 'pay_456', orderCode: 'VNX-456', amount: 1000,
      clientIp: '192.0.2.10', expiresAt: new Date('2026-10-01T12:15:00+07:00'),
      createdAt: new Date('2026-10-01T05:00:00Z'),
    });
    const params = Object.fromEntries(new URL(url).searchParams.entries());
    const signedParams = params;
    expect(await full.verifyCallback(signedParams)).toBe(true);

    const merchantOnly = service({
      VNPAY_TMN_CODE: 'TESTMERCHANT',
      VNPAY_HASH_SECRET: 'a'.repeat(32),
    });
    expect(await merchantOnly.verifyCallback(signedParams)).toBe(true);
    expect(await merchantOnly.matchesMerchant(signedParams)).toBe(true);
  });

  it('queries and validates a signed VNPay QueryDR response', async () => {
    const vnpay = service();
    const previousIp = process.env.VNPAY_SERVER_IP;
    process.env.VNPAY_SERVER_IP = '198.51.100.10';
    const response: Record<string, string> = {
      vnp_ResponseId: 'response-1', vnp_Command: 'querydr', vnp_ResponseCode: '00',
      vnp_Message: 'Confirm Success', vnp_TmnCode: 'TESTMERCHANT', vnp_TxnRef: 'pay_789',
      vnp_Amount: '12500000', vnp_BankCode: 'NCB', vnp_PayDate: '20261001120000',
      vnp_TransactionNo: '12345678', vnp_TransactionType: '01', vnp_TransactionStatus: '00',
      vnp_OrderInfo: 'Thanh toan don hang VNX-789', vnp_PromotionCode: '', vnp_PromotionAmount: '0',
    };
    const responseFields = [
      'vnp_ResponseId', 'vnp_Command', 'vnp_ResponseCode', 'vnp_Message', 'vnp_TmnCode',
      'vnp_TxnRef', 'vnp_Amount', 'vnp_BankCode', 'vnp_PayDate', 'vnp_TransactionNo',
      'vnp_TransactionType', 'vnp_TransactionStatus', 'vnp_OrderInfo', 'vnp_PromotionCode',
      'vnp_PromotionAmount',
    ];
    response.vnp_SecureHash = createHmac('sha512', 'a'.repeat(32))
      .update(responseFields.map((key) => response[key]).join('|'), 'utf8').digest('hex');
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, json: async () => response,
    } as Response);

    await expect(vnpay.queryTransaction({
      paymentId: 'pay_789', orderCode: 'VNX-789', amount: 125000, createdAt: new Date('2026-10-01T05:00:00Z'),
    })).resolves.toMatchObject({ transactionStatus: '00', transactionNo: '12345678' });
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(fetchMock.mock.calls[0][0]).toBe('https://sandbox.vnpayment.vn/merchant_webapi/api/transaction');
    expect(request.vnp_Command).toBe('querydr');
    expect(request.vnp_TxnRef).toBe('pay_789');
    expect(request.vnp_IpAddr).toBe('198.51.100.10');
    fetchMock.mockRestore();
    if (previousIp === undefined) delete process.env.VNPAY_SERVER_IP;
    else process.env.VNPAY_SERVER_IP = previousIp;
  });
});
