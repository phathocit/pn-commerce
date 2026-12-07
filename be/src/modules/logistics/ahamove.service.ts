import { BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { timingSafeEqual } from 'node:crypto';
import type { Env } from 'config/env.config';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { ChatGateway } from '../chat/chat.gateway';
import { NotificationsService } from '../notifications/notifications.service';

export type AhamoveEnvironment = 'STAGING' | 'PRODUCTION';
export const AHAMOVE_WEBHOOK_HEADER = 'X-VNX-AHAMOVE-Secret';
export type AhamoveSettingsInput = {
  apiKey?: string; mobile?: string; apiDomain?: string; partnerId?: string; registeredName?: string;
  pickupName?: string; pickupMobile?: string; pickupAddress?: string; pickupLat?: number; pickupLng?: number;
};
type AhamoveCredentials = { apiKey: string; mobile: string; apiDomain: string; environment: AhamoveEnvironment };
type AhamovePickup = { name: string; mobile: string; address: string; lat: number; lng: number };
export type AhamovePoint = { address: string; name: string; mobile: string; lat?: number; lng?: number };
export type AhamoveParcel = { name: string; quantity: number; price: number; weightGrams: number; lengthCm: number; widthCm: number; heightCm: number };
type AhamoveStatusPayload = { status?: unknown; sub_status?: unknown; cancel_by_user?: unknown; cancel_comment?: unknown; cancel_code?: unknown; path?: unknown };

function normalizeStatus(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase().replace(/\s+/g, ' ');
  return normalized && /^[A-Z0-9_-]+(?: [A-Z0-9_-]+)*$/.test(normalized) ? normalized : null;
}

function destinationStatus(path: unknown): string | null {
  if (!Array.isArray(path) || path.length < 2) return null;
  const destination = path[path.length - 1];
  return destination && typeof destination === 'object'
    ? normalizeStatus((destination as { status?: unknown }).status)
    : null;
}

function destinationFailure(path: unknown): { comment: string | null; at: Date | null } {
  if (!Array.isArray(path) || path.length < 2) return { comment: null, at: null };
  const destination = path[path.length - 1];
  if (!destination || typeof destination !== 'object') return { comment: null, at: null };
  const point = destination as { status?: unknown; fail_comment?: unknown; fail_time?: unknown };
  if (normalizeStatus(point.status) !== 'FAILED') return { comment: null, at: null };
  const comment = typeof point.fail_comment === 'string' ? point.fail_comment.trim().slice(0, 500) || null : null;
  const seconds = typeof point.fail_time === 'number' ? point.fail_time : typeof point.fail_time === 'string' ? Number(point.fail_time) : NaN;
  const date = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
  return { comment, at: date && Number.isFinite(date.getTime()) ? date : null };
}

function providerFailure(value: unknown, fallback: string) {
  const parts = (input: unknown, depth = 0): { code?: string; message?: string } => {
    if (typeof input === 'string') return { message: input };
    if (Array.isArray(input)) return input.slice(0, 3).map((item) => parts(item, depth + 1)).find((item) => item.code || item.message) ?? {};
    if (depth > 3 || !input || typeof input !== 'object') return {};
    const record = input as Record<string, unknown>;
    const codeValue = record.code ?? record.error_code ?? record.errorCode;
    const messageValue = record.message ?? record.error_message ?? record.error_description ?? record.description ?? record.detail ?? record.reason;
    const nested = parts(record.error ?? record.data ?? record.errors, depth + 1);
    const code = typeof codeValue === 'string' || typeof codeValue === 'number'
      ? String(codeValue)
      : typeof record.error === 'string' && messageValue ? record.error : nested.code;
    const message = typeof messageValue === 'string' ? messageValue : typeof record.error === 'string' ? record.error : nested.message;
    return { code, message };
  };
  const parsed = parts(value);
  const code = parsed.code?.replace(/[\r\n\u0000-\u001f]/g, ' ').trim().slice(0, 80);
  const message = parsed.message?.replace(/[\r\n\u0000-\u001f]/g, ' ').trim().slice(0, 240);
  return [code, message].filter(Boolean).join(' · ') || fallback;
}

function isDemoDeployment() {
  return process.env.PNTECH_DEMO_MODE !== 'false';
}

@Injectable()
export class AhamoveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly redis: RedisService,
    private readonly chatGateway: ChatGateway,
    private readonly notifications: NotificationsService,
  ) {}

  private domain(value: string) {
    let url: URL;
    try { url = new URL(value.trim()); }
    catch { throw new BadRequestException('API Domain Ahamove không hợp lệ.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.port ||
      !['partner-apistg.ahamove.com', 'partner-api.ahamove.com'].includes(url.hostname) || !['/', '/v3', '/v3/'].includes(url.pathname))
      throw new BadRequestException('API Domain phải là endpoint Ahamove v3 chính thức.');
    return { apiDomain: `https://${url.hostname}/v3`, environment: (url.hostname === 'partner-apistg.ahamove.com' ? 'STAGING' : 'PRODUCTION') as AhamoveEnvironment };
  }

  private async row() { return this.prisma.logisticsIntegrationSettings.findUnique({ where: { id: 'default' } }); }

  async adminSettings() {
    const row = await this.row();
    const configured = Boolean(row?.ahamoveApiKeyCiphertext && row.ahamoveApiKeyIv && row.ahamoveApiKeyAuthTag && row.ahamoveMobile);
    return {
      configured,
      readyForBooking: configured && Boolean(row?.ahamovePickupName && row.ahamovePickupMobile && row.ahamovePickupAddress &&
        row.ahamovePickupLat != null && row.ahamovePickupLng != null),
      keyHint: configured ? '••••••••' : '', mobile: row?.ahamoveMobile ?? '',
      partnerId: row?.ahamovePartnerId ?? '', registeredName: row?.ahamoveRegisteredName ?? '',
      apiDomain: row?.ahamoveApiDomain ?? 'https://partner-apistg.ahamove.com/v3',
      environment: row?.ahamoveApiDomain === 'https://partner-api.ahamove.com/v3' ? 'PRODUCTION' as const : 'STAGING' as const,
      webhookUrl: `${this.config.get('FRONTEND_URL', { infer: true }).replace(/\/$/, '')}/api/v1/logistics/webhooks/ahamove/`,
      webhookHeaderName: AHAMOVE_WEBHOOK_HEADER,
      webhookSecretSet: Boolean(row?.ahamoveWebhookSecretCiphertext && row.ahamoveWebhookSecretIv && row.ahamoveWebhookSecretAuthTag),
      pickupName: row?.ahamovePickupName ?? '', pickupMobile: row?.ahamovePickupMobile ?? '',
      pickupAddress: row?.ahamovePickupAddress ?? '', pickupLat: row?.ahamovePickupLat ?? null,
      pickupLng: row?.ahamovePickupLng ?? null, updatedAt: row?.updatedAt ?? null,
    };
  }

  private encryptionKey() {
    const key = this.config.get('TELEGRAM_CONFIG_ENCRYPTION_KEY', { infer: true });
    if (!key) throw new Error('Thiếu khóa mã hóa cấu hình tích hợp.');
    return Buffer.from(key, 'hex');
  }

  private encrypt(value: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('hex'), authTag: cipher.getAuthTag().toString('hex') };
  }

  private decryptSecret(secret: { ciphertext: string | null; iv: string | null; authTag: string | null }) {
    if (!secret.ciphertext || !secret.iv || !secret.authTag) throw new BadRequestException('Webhook Ahamove chưa được cấu hình secret.');
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), Buffer.from(secret.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(secret.authTag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(secret.ciphertext, 'base64')), decipher.final()]).toString('utf8');
  }

  private decrypt(row: { ahamoveApiKeyCiphertext: string | null; ahamoveApiKeyIv: string | null; ahamoveApiKeyAuthTag: string | null }) {
    return this.decryptSecret({ ciphertext: row.ahamoveApiKeyCiphertext, iv: row.ahamoveApiKeyIv, authTag: row.ahamoveApiKeyAuthTag });
  }

  private async credentials(input: AhamoveSettingsInput = {}): Promise<AhamoveCredentials> {
    const row = await this.row();
    const apiKey = input.apiKey?.trim() || (row ? this.decrypt(row) : '');
    const mobile = input.mobile?.trim() || row?.ahamoveMobile || '';
    const { apiDomain, environment } = this.domain(input.apiDomain || row?.ahamoveApiDomain || 'https://partner-apistg.ahamove.com/v3');
    if (!apiKey || apiKey.length > 512) throw new BadRequestException('API key Ahamove không hợp lệ.');
    if (!/^(?:\+?84|0)\d{9,10}$/.test(mobile)) throw new BadRequestException('Số điện thoại tài khoản Ahamove không hợp lệ.');
    if (environment === 'PRODUCTION' && (process.env.NODE_ENV !== 'production' || isDemoDeployment())) throw new BadRequestException('Demo chỉ kết nối Ahamove sandbox.');
    return { apiKey, mobile, apiDomain, environment };
  }

  private tokenCacheKey(credentials: AhamoveCredentials) {
    return `logistics:ahamove:token:${createHash('sha256').update(`${credentials.apiDomain}:${credentials.mobile}:${credentials.apiKey}`).digest('hex')}`;
  }

  private async token(credentials: AhamoveCredentials, force = false) {
    const key = this.tokenCacheKey(credentials);
    if (!force) {
      const cached = await this.redis.get(key);
      if (cached) return cached;
    }
    let response: Response;
    try {
      response = await fetch(`${credentials.apiDomain}/accounts/token`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: credentials.mobile, api_key: credentials.apiKey }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch { throw new ServiceUnavailableException('Không kết nối được Ahamove.'); }
    const data = await response.json().catch(() => null) as { token?: string } | null;
    if (!response.ok || !data?.token) throw new BadRequestException('Ahamove từ chối API key hoặc số điện thoại. Hãy kiểm tra môi trường và tài khoản đăng ký.');
    await this.redis.set(key, data.token, 240);
    return data.token;
  }

  private async request<T>(credentials: AhamoveCredentials, path: string, method = 'GET', body?: unknown): Promise<T> {
    const send = async (token: string) => fetch(`${credentials.apiDomain}${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(12_000),
    });
    let response: Response;
    const accessToken = await this.token(credentials);
    try { response = await send(accessToken); }
    catch { throw new ServiceUnavailableException('Ahamove chưa phản hồi. Vui lòng thử lại.'); }
    if (response.status === 401) {
      await this.redis.del(this.tokenCacheKey(credentials));
      const refreshedToken = await this.token(credentials, true);
      try { response = await send(refreshedToken); }
      catch { throw new ServiceUnavailableException('Ahamove chưa phản hồi. Vui lòng thử lại.'); }
    }
    const responseText = await response.text().catch(() => '');
    let responseBody: unknown = responseText;
    try { responseBody = JSON.parse(responseText) as unknown; } catch {}
    if (!response.ok) {
      const reason = providerFailure(responseBody, 'Không có mô tả lỗi từ Ahamove. Kiểm tra địa chỉ, dịch vụ và hạn mức tài khoản.');
      throw new BadRequestException(`Ahamove từ chối yêu cầu (HTTP ${response.status})${reason ? ` · ${reason}` : ''}`);
    }
    return responseBody as T;
  }

  async test(input: AhamoveSettingsInput = {}) {
    const credentials = await this.credentials(input);
    const cities = await this.request<Array<{ _id: string; name_vi_vn?: string }>>(credentials, '/cities?country_id=VN');
    if (!Array.isArray(cities)) throw new ServiceUnavailableException('Ahamove trả danh sách thành phố không hợp lệ.');
    return { success: true, message: 'Đã xác thực tài khoản Ahamove và tải danh sách khu vực phục vụ.',
      environment: credentials.environment, cityCount: cities.length };
  }

  async save(adminId: string, input: AhamoveSettingsInput) {
    const credentials = await this.credentials(input);
    if (!input.pickupName?.trim() || !input.pickupMobile?.trim() || !input.pickupAddress?.trim() ||
      input.pickupName.length > 120 || input.pickupAddress.length > 300 || !/^(?:\+?84|0)\d{9,10}$/.test(input.pickupMobile.trim()) ||
      !Number.isFinite(input.pickupLat) || !Number.isFinite(input.pickupLng) ||
      input.pickupLat! < 8 || input.pickupLat! > 24 || input.pickupLng! < 102 || input.pickupLng! > 110)
      throw new BadRequestException('Hãy nhập đầy đủ địa chỉ, liên hệ và tọa độ điểm lấy hàng tại Việt Nam.');
    await this.test(input);
    const encrypted = this.encrypt(credentials.apiKey);
    const data = {
      ahamoveApiKeyCiphertext: encrypted.ciphertext, ahamoveApiKeyIv: encrypted.iv, ahamoveApiKeyAuthTag: encrypted.authTag,
      ahamoveMobile: credentials.mobile, ahamoveApiDomain: credentials.apiDomain,
      ahamovePartnerId: input.partnerId?.trim() || null, ahamoveRegisteredName: input.registeredName?.trim() || null,
      ahamovePickupName: input.pickupName.trim(), ahamovePickupMobile: input.pickupMobile.trim(),
      ahamovePickupAddress: input.pickupAddress.trim(), ahamovePickupLat: input.pickupLat!, ahamovePickupLng: input.pickupLng!,
      updatedByAdminId: adminId,
    };
    await this.prisma.logisticsIntegrationSettings.upsert({ where: { id: 'default' }, create: { id: 'default', ...data }, update: data });
    return this.adminSettings();
  }

  async remove(adminId: string) {
    await this.prisma.logisticsIntegrationSettings.updateMany({ where: { id: 'default' }, data: {
      ahamoveApiKeyCiphertext: null, ahamoveApiKeyIv: null, ahamoveApiKeyAuthTag: null,
      ahamoveMobile: null, ahamovePartnerId: null, ahamoveRegisteredName: null, ahamoveApiDomain: null,
      ahamovePickupName: null, ahamovePickupMobile: null, ahamovePickupAddress: null,
      ahamovePickupLat: null, ahamovePickupLng: null, updatedByAdminId: adminId,
    } });
    return this.adminSettings();
  }

  private async pickup(): Promise<AhamovePickup> {
    const row = await this.row();
    if (!row?.ahamovePickupName || !row.ahamovePickupMobile || !row.ahamovePickupAddress ||
      row.ahamovePickupLat == null || row.ahamovePickupLng == null) throw new BadRequestException('Chưa cấu hình điểm lấy hàng Ahamove.');
    return { name: row.ahamovePickupName, mobile: row.ahamovePickupMobile, address: row.ahamovePickupAddress,
      lat: row.ahamovePickupLat, lng: row.ahamovePickupLng };
  }

  async services() {
    const credentials = await this.credentials();
    const pickup = await this.pickup();
    const query = new URLSearchParams({ lat: String(pickup.lat), lng: String(pickup.lng) });
    const services = await this.request<Array<{ _id: string; name_vi_vn?: string; name?: string; cod?: number }>>(credentials, `/services?${query}`);
    if (!Array.isArray(services)) throw new ServiceUnavailableException('Ahamove chưa trả danh sách dịch vụ.');
    return services.filter((item) => item._id).map((item) => ({ id: item._id, name: item.name_vi_vn || item.name || item._id, codLimit: item.cod ?? null }));
  }

  private orderBody(input: { destination: AhamovePoint; parcels: AhamoveParcel[]; orderCode: string; trackingNumber?: string; codAmount: number;
    serviceId: string; paymentMethod: 'CASH' | 'BALANCE' }) {
    return this.pickup().then((pickup) => ({
      order_time: 0,
      path: [pickup, { ...input.destination, cod: input.codAmount, tracking_number: input.trackingNumber ?? input.orderCode,
        item_value: Math.round(input.parcels.reduce((sum, item) => sum + item.price * item.quantity, 0)) }],
      service_id: input.serviceId, requests: [], payment_method: input.paymentMethod,
      items: input.parcels.map((item, index) => ({ _id: String(index + 1), name: item.name, num: item.quantity, price: Math.round(item.price) })),
      package_detail: input.parcels.map((item) => ({ weight: item.weightGrams * item.quantity / 1000,
        length: item.lengthCm, width: item.widthCm, height: item.heightCm, description: item.name })),
    }));
  }

  async estimate(input: Parameters<AhamoveService['orderBody']>[0]) {
    const credentials = await this.credentials();
    const body = await this.orderBody(input);
    const { service_id, requests: _requests, ...rest } = body;
    const response = await this.request<Array<{ service_id: string; data?: { total_fee?: number; total_price?: number } }>>(
      credentials, '/orders/estimates', 'POST', { ...rest, services: [{ _id: service_id, requests: [] }] },
    );
    const serviceResult = response?.find((item) => item.service_id === service_id);
    const quote = serviceResult?.data;
    const fee = quote?.total_fee ?? quote?.total_price;
    if (!Number.isInteger(fee) || fee! < 0) {
      const reason = providerFailure(serviceResult, 'Ahamove chưa trả phí cho dịch vụ này. Kiểm tra địa chỉ, loại dịch vụ và thông tin kiện hàng.');
      throw new ServiceUnavailableException(`Ahamove chưa báo được phí: ${reason}`);
    }
    return { serviceId: service_id, fee: fee! };
  }

  async create(input: Parameters<AhamoveService['orderBody']>[0]) {
    const credentials = await this.credentials();
    const body = await this.orderBody(input);
    const result = await this.request<{ order_id?: string; status?: string; shared_link?: string; order?: { total_fee?: number } }>(credentials, '/orders', 'POST', body);
    if (!result?.order_id) throw new ServiceUnavailableException('Ahamove chưa trả mã vận đơn. Kiểm tra trên Partner Portal trước khi thử lại.');
    return { orderId: result.order_id, status: result.status ?? 'ASSIGNING',
      trackingUrl: result.shared_link ?? null, fee: result.order?.total_fee ?? null, environment: credentials.environment };
  }

  async detail(orderId: string, environment: AhamoveEnvironment) {
    const credentials = await this.credentials();
    if (credentials.environment !== environment) throw new BadRequestException('Môi trường Ahamove khác môi trường của vận đơn.');
    return this.request<{ _id: string; status: string; sub_status?: string; cancel_by_user?: boolean; cancel_comment?: string; total_fee?: number; path?: Array<{ status?: string; tracking_number?: string; fail_comment?: string | null; fail_time?: number | string | null }> }>(credentials, `/orders/${encodeURIComponent(orderId)}`);
  }

  async createWebhookSecret(adminId: string) {
    const secret = randomBytes(32).toString('base64url');
    const encrypted = this.encrypt(secret);
    await this.prisma.logisticsIntegrationSettings.upsert({
      where: { id: 'default' }, create: { id: 'default', ahamoveWebhookSecretCiphertext: encrypted.ciphertext,
        ahamoveWebhookSecretIv: encrypted.iv, ahamoveWebhookSecretAuthTag: encrypted.authTag, updatedByAdminId: adminId },
      update: { ahamoveWebhookSecretCiphertext: encrypted.ciphertext, ahamoveWebhookSecretIv: encrypted.iv,
        ahamoveWebhookSecretAuthTag: encrypted.authTag, updatedByAdminId: adminId },
    });
    return { secret, headerName: AHAMOVE_WEBHOOK_HEADER,
      message: 'Đã tạo secret webhook Ahamove. Hãy cập nhật ngay custom header trong Portal; secret chỉ hiển thị lần này.' };
  }

  async handleWebhook(payload: unknown, suppliedSecret?: string) {
    const row = await this.row();
    if (!row?.ahamoveWebhookSecretCiphertext || !row.ahamoveWebhookSecretIv || !row.ahamoveWebhookSecretAuthTag || !suppliedSecret)
      throw new UnauthorizedException('Webhook Ahamove chưa được cấu hình xác thực.');
    const expectedBuffer = Buffer.from(this.decryptSecret({ ciphertext: row.ahamoveWebhookSecretCiphertext,
      iv: row.ahamoveWebhookSecretIv, authTag: row.ahamoveWebhookSecretAuthTag }));
    const suppliedBuffer = Buffer.from(suppliedSecret);
    if (expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer))
      throw new UnauthorizedException('Webhook Ahamove không được xác thực.');
    if (!payload || typeof payload !== 'object') throw new BadRequestException('Callback Ahamove không hợp lệ.');
    const event = payload as { _id?: unknown } & AhamoveStatusPayload;
    if (typeof event.status !== 'string' || event.status.length > 80 || typeof event._id !== 'string' || event._id.length > 160)
      throw new BadRequestException('Callback Ahamove thiếu mã đơn hoặc trạng thái.');
    const externalId = event._id.replace(/-\d+$/, '');
    const status = normalizeStatus(event.status);
    const subStatus = event.sub_status === undefined ? undefined : normalizeStatus(event.sub_status);
    const deliveryStatus = destinationStatus(event.path);
    const failure = destinationFailure(event.path);
    if (!status || (event.sub_status !== undefined && event.sub_status !== null && !subStatus))
      throw new BadRequestException('Callback Ahamove có trạng thái không hợp lệ.');
    if (event.cancel_by_user !== undefined && event.cancel_by_user !== null && typeof event.cancel_by_user !== 'boolean')
      throw new BadRequestException('Callback Ahamove có thông tin người hủy không hợp lệ.');
    const rawCancelComment = event.cancel_comment ?? event.cancel_code;
    if (rawCancelComment !== undefined && rawCancelComment !== null && typeof rawCancelComment !== 'string')
      throw new BadRequestException('Callback Ahamove có lý do hủy không hợp lệ.');
    const cancelByUser = typeof event.cancel_by_user === 'boolean' ? event.cancel_by_user : null;
    const cancelComment = typeof rawCancelComment === 'string' ? rawCancelComment.trim().slice(0, 500) || null : null;
    const shipment = await this.prisma.orderShipment.findFirst({
      where: { provider: 'AHAMOVE', externalId },
      select: { id: true, orderId: true, status: true, subStatus: true, deliveryStatus: true, deliveryFailureComment: true, deliveryFailedAt: true, cancelByUser: true, cancelComment: true,
        order: { select: { orderCode: true } } },
    });
    if (!shipment) return { success: true, ignored: true };
    const lastSyncedAt = new Date();
    const dedupeKey = `shipment:${shipment.id}:${randomBytes(8).toString('hex')}`;
    const nextSubStatus = subStatus === undefined ? shipment.subStatus : subStatus;
    const nextDeliveryStatus = deliveryStatus ?? shipment.deliveryStatus;
    const nextDeliveryFailureComment = failure.comment ?? shipment.deliveryFailureComment;
    const nextDeliveryFailedAt = failure.at ?? shipment.deliveryFailedAt;
    const nextCancelByUser = status === 'CANCELLED' ? cancelByUser ?? shipment.cancelByUser : shipment.cancelByUser;
    const nextCancelComment = status === 'CANCELLED' ? cancelComment ?? shipment.cancelComment : shipment.cancelComment;
    const changedState = shipment.status !== status || shipment.subStatus !== nextSubStatus || shipment.deliveryStatus !== nextDeliveryStatus ||
      shipment.cancelByUser !== nextCancelByUser || shipment.cancelComment !== nextCancelComment ||
      shipment.deliveryFailureComment !== nextDeliveryFailureComment || shipment.deliveryFailedAt?.getTime() !== nextDeliveryFailedAt?.getTime();
    const needsAttention = status === 'CANCELLED' || subStatus === 'IN_RETURN' || subStatus === 'RETURNED' || deliveryStatus === 'FAILED';
    const statusSummary = [status, nextSubStatus, nextDeliveryStatus ? `điểm giao ${nextDeliveryStatus}` : null].filter(Boolean).join(' · ');
    let changed = false;
    if (changedState) changed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.orderShipment.updateMany({
        where: { id: shipment.id, status: shipment.status, subStatus: shipment.subStatus, deliveryStatus: shipment.deliveryStatus,
          deliveryFailureComment: shipment.deliveryFailureComment, deliveryFailedAt: shipment.deliveryFailedAt },
        data: { status, subStatus: nextSubStatus, deliveryStatus: nextDeliveryStatus, cancelByUser: nextCancelByUser,
          cancelComment: nextCancelComment, deliveryFailureComment: nextDeliveryFailureComment, deliveryFailedAt: nextDeliveryFailedAt,
          lastSyncedAt, lastError: null },
      });
      if (!result.count) return false;
      await tx.orderEvent.create({ data: { orderId: shipment.orderId, type: 'SHIPMENT_STATUS_CHANGED', source: 'AHAMOVE',
        message: `Ahamove cập nhật vận đơn ${externalId}: ${statusSummary}${status === 'CANCELLED' && nextCancelComment ? ` · Lý do hủy: ${nextCancelComment}` : ''}${deliveryStatus === 'FAILED' && nextDeliveryFailureComment ? ` · Lý do giao thất bại: ${nextDeliveryFailureComment}` : ''}${deliveryStatus === 'FAILED' && nextDeliveryFailedAt ? ` · ${nextDeliveryFailedAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}` : ''}.`,
        metadata: { provider: 'AHAMOVE', externalId,
          from: { status: shipment.status, subStatus: shipment.subStatus, deliveryStatus: shipment.deliveryStatus,
            deliveryFailureComment: shipment.deliveryFailureComment, deliveryFailedAt: shipment.deliveryFailedAt },
          to: { status, subStatus: nextSubStatus, deliveryStatus: nextDeliveryStatus,
            deliveryFailureComment: nextDeliveryFailureComment, deliveryFailedAt: nextDeliveryFailedAt }, cancelByUser: nextCancelByUser, cancelComment: nextCancelComment } } });
      await this.notifications.recordForAdmins(tx, {
        type: needsAttention ? 'ORDER_ISSUE' : 'SHIPMENT_STATUS',
        title: needsAttention ? `Ahamove cần xử lý vận đơn ${shipment.order.orderCode}` : `Ahamove cập nhật vận đơn ${shipment.order.orderCode}`,
        body: `${shipment.status}${shipment.subStatus ? ` · ${shipment.subStatus}` : ''} → ${statusSummary}${status === 'CANCELLED' && nextCancelComment ? ` · ${nextCancelComment}` : ''}${deliveryStatus === 'FAILED' && nextDeliveryFailureComment ? ` · ${nextDeliveryFailureComment}` : ''}`,
        href: `/admin/orders/${shipment.orderId}`,
        dedupeKey,
      });
      return true;
    }); else await this.prisma.orderShipment.update({ where: { id: shipment.id }, data: { lastSyncedAt, lastError: null } });
    if (changed) void this.notifications.publishDedupeKey(dedupeKey).catch(() => undefined);
    if (changed) this.chatGateway.emitShipmentUpdate({ orderId: shipment.orderId, orderCode: shipment.order.orderCode,
      provider: 'AHAMOVE', externalId, status, subStatus: nextSubStatus, deliveryStatus: nextDeliveryStatus,
      cancelByUser: nextCancelByUser, cancelComment: nextCancelComment, deliveryFailureComment: nextDeliveryFailureComment,
      deliveryFailedAt: nextDeliveryFailedAt, lastSyncedAt });
    return { success: true, updated: changed };
  }

  async trackingUrl(orderId: string, environment: AhamoveEnvironment) {
    const credentials = await this.credentials();
    if (credentials.environment !== environment) throw new BadRequestException('Môi trường Ahamove khác môi trường của vận đơn.');
    const result = await this.request<{ shared_link?: string }>(credentials, `/orders/${encodeURIComponent(orderId)}/shared-link`);
    if (!result?.shared_link || !/^https:\/\/(?:expressstg|express)\.ahamove\.com\//.test(result.shared_link))
      throw new ServiceUnavailableException('Ahamove chưa trả liên kết theo dõi hợp lệ.');
    return { url: result.shared_link };
  }

  async cancel(orderId: string, environment: AhamoveEnvironment) {
    const credentials = await this.credentials();
    if (credentials.environment !== environment) throw new BadRequestException('Môi trường Ahamove khác môi trường của vận đơn.');
    await this.request<Record<string, never>>(credentials, `/orders/${encodeURIComponent(orderId)}`, 'DELETE', { comment: 'Khách hàng muốn hủy đơn' });
  }

  async findByTracking(orderCode: string, createdAt: Date = new Date()) {
    const credentials = await this.credentials();
    const fromTime = Math.floor((createdAt.getTime() - 24 * 60 * 60_000) / 1000);
    const query = new URLSearchParams({ tracking_number: orderCode, from_time: String(fromTime) });
    try {
      const result = await this.request<Array<{ _id: string; status: string }>>(credentials,
        `/orders/tracks/${encodeURIComponent(orderCode)}?from_time=${fromTime}`);
      return Array.isArray(result) ? result : [];
    } catch (error) {
      if (error instanceof BadRequestException && error.message.includes('HTTP 404')) {
        // The Ahamove v3 reference shows both a query route and a path route for this lookup.
        try {
          const result = await this.request<Array<{ _id: string; status: string }>>(credentials, `/orders/tracks?${query}`);
          return Array.isArray(result) ? result : [];
        } catch (fallbackError) {
          if (fallbackError instanceof BadRequestException && fallbackError.message.includes('HTTP 404')) return [];
          throw fallbackError;
        }
      }
      throw error;
    }
  }
}
