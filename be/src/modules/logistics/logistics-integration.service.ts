import { BadRequestException, HttpException, HttpStatus, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Env } from 'config/env.config';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { ChatGateway } from '../chat/chat.gateway';
import { NotificationsService } from '../notifications/notifications.service';

type Secret = { ciphertext: string; iv: string; authTag: string };
type GhnEnvironment = 'STAGING' | 'PRODUCTION';
type GhnCredentials = { token: string; shopId: string; environment: GhnEnvironment };
type GhnProvince = { _id: number; name: string; type?: string; status?: number };
type GhnWard = { _id: number; name: string; type?: string; status?: number; parent_id?: number };
type GhnDistrict = { DistrictID: number; DistrictName: string; Status?: number; ProvinceID?: number };
type GhnLegacyProvince = { ProvinceID: number; ProvinceName: string; Status?: number };
type GhnLegacyWard = { WardCode: string; WardName: string; Status?: number; DistrictID?: number };
type GhnResponse<T> = { code?: number; message?: string; data?: T };
export type GhnPreviewItem = { name: string; quantity: number; price: number; weight: number; length: number; width: number; height: number };
type VietmapBoundary = { type: number; name?: string; full_name?: string };
type VietmapSuggestion = { ref_id?: string; display?: string; name?: string; boundaries?: VietmapBoundary[]; data_new?: { ref_id?: string; display?: string; address?: string; boundaries?: VietmapBoundary[]; name?: string } | null; data_old?: { ref_id?: string; display?: string; address?: string; boundaries?: VietmapBoundary[]; name?: string } | null };
type VietmapPlace = { display?: string; address?: string; name?: string; city?: string; district?: string; ward?: string; lat?: number; lng?: number };
type AddressFormat = 'CURRENT' | 'LEGACY';

const GHN_ADDRESS_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
export type ShippingFallbackFee = { addressFormat: AddressFormat; provinceCode: string; provinceName: string; fee: number };

const settingsId = 'default';

function isDemoDeployment() {
  return process.env.PNTECH_DEMO_MODE !== 'false';
}

function normalizePlace(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd')
    .toLocaleLowerCase('vi').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(tinh|thanh pho|tp|phuong|xa|dac khu)\s+/, '');
}

@Injectable()
export class LogisticsIntegrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly redis: RedisService,
    private readonly chatGateway: ChatGateway,
    private readonly notifications: NotificationsService,
  ) {}

  private encryptionKey() {
    const value = this.config.get('TELEGRAM_CONFIG_ENCRYPTION_KEY', { infer: true });
    if (!value) throw new Error('Thiếu khóa mã hóa cấu hình tích hợp.');
    return Buffer.from(value, 'hex');
  }

  private encrypt(value: string): Secret {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('hex'), authTag: cipher.getAuthTag().toString('hex') };
  }

  private decrypt(secret: Secret): string {
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), Buffer.from(secret.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(secret.authTag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(secret.ciphertext, 'base64')), decipher.final()]).toString('utf8');
  }

  private async row() {
    return this.prisma.logisticsIntegrationSettings.findUnique({ where: { id: settingsId } });
  }

  async adminSettings() {
    const row = await this.row();
    const vietmapKeySet = Boolean(row?.vietmapKeyCiphertext && row.vietmapKeyIv && row.vietmapKeyAuthTag);
    const ghnTokenSet = Boolean(row?.ghnTokenCiphertext && row.ghnTokenIv && row.ghnTokenAuthTag);
    return {
      shippingFallbackFees: this.shippingFallbackFees(row?.shippingFallbackFees),
      vietmap: { configured: vietmapKeySet, keyHint: vietmapKeySet ? '••••••••' : '', updatedAt: row?.updatedAt ?? null },
      ghn: {
        configured: ghnTokenSet && Boolean(row?.ghnShopId),
        readyForRates: ghnTokenSet && Boolean(row?.ghnShopId && row.ghnOriginProvinceId && row.ghnOriginWardId),
        tokenHint: ghnTokenSet ? '••••••••' : '',
        shopId: row?.ghnShopId ?? '',
        environment: (row?.ghnEnvironment ?? 'STAGING') as GhnEnvironment,
        originProvince: row?.ghnOriginProvinceId ? { id: row.ghnOriginProvinceId, name: row.ghnOriginProvinceName } : null,
        originWard: row?.ghnOriginWardId ? { id: row.ghnOriginWardId, name: row.ghnOriginWardName } : null,
        webhookUrl: `${(process.env.PUBLIC_SITE_URL ?? process.env.FRONTEND_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/api/v1/logistics/webhooks/ghn/`,
        webhookSecretSet: Boolean(row?.ghnWebhookSecretCiphertext && row.ghnWebhookSecretIv && row.ghnWebhookSecretAuthTag),
        updatedAt: row?.updatedAt ?? null,
      },
    };
  }

  private shippingFallbackFees(value: unknown): ShippingFallbackFee[] {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is ShippingFallbackFee => !!item &&
      typeof item === 'object' &&
      ((item as ShippingFallbackFee).addressFormat === 'CURRENT' || (item as ShippingFallbackFee).addressFormat === 'LEGACY') &&
      typeof (item as ShippingFallbackFee).provinceCode === 'string' &&
      typeof (item as ShippingFallbackFee).provinceName === 'string' &&
      Number.isSafeInteger((item as ShippingFallbackFee).fee) && (item as ShippingFallbackFee).fee > 0);
  }

  async checkoutShippingFallbackFee(addressFormat: AddressFormat, provinceCode: string) {
    if (!/^\d{1,12}$/.test(provinceCode)) throw new BadRequestException('Tỉnh/thành giao hàng không hợp lệ.');
    const row = await this.row();
    return this.shippingFallbackFees(row?.shippingFallbackFees).find((item) =>
      item.addressFormat === addressFormat && item.provinceCode === provinceCode) ?? null;
  }

  async saveShippingFallbackFees(adminId: string, value: unknown) {
    if (!Array.isArray(value) || value.length > 200) throw new BadRequestException('Danh sách phí dự phòng không hợp lệ.');
    const fees = value.map((item): ShippingFallbackFee => {
      if (!item || typeof item !== 'object') throw new BadRequestException('Một mức phí dự phòng không hợp lệ.');
      const entry = item as Record<string, unknown>;
      if ((entry.addressFormat !== 'CURRENT' && entry.addressFormat !== 'LEGACY') ||
        typeof entry.provinceCode !== 'string' || !/^\d{1,12}$/.test(entry.provinceCode) ||
        typeof entry.provinceName !== 'string' || !entry.provinceName.trim() || entry.provinceName.length > 120 ||
        !Number.isSafeInteger(entry.fee) || Number(entry.fee) < 1 || Number(entry.fee) > 5_000_000)
        throw new BadRequestException('Tỉnh/thành hoặc mức phí dự phòng không hợp lệ (phí từ 1 đến 5.000.000đ).');
      return { addressFormat: entry.addressFormat, provinceCode: entry.provinceCode, provinceName: entry.provinceName.trim(), fee: Number(entry.fee) };
    });
    const keys = fees.map((fee) => `${fee.addressFormat}:${fee.provinceCode}`);
    if (new Set(keys).size !== keys.length) throw new BadRequestException('Không thể cấu hình trùng tỉnh/thành trong cùng một loại địa chỉ.');
    await this.prisma.logisticsIntegrationSettings.upsert({
      where: { id: settingsId },
      create: { id: settingsId, shippingFallbackFees: fees, updatedByAdminId: adminId },
      update: { shippingFallbackFees: fees, updatedByAdminId: adminId },
    });
    return this.adminSettings();
  }


  private async vietmapKey(candidate?: string) {
    const value = candidate?.trim();
    if (value) return value;
    const row = await this.row();
    if (!row?.vietmapKeyCiphertext || !row.vietmapKeyIv || !row.vietmapKeyAuthTag)
      throw new BadRequestException('Hãy nhập VietMap API key trước.');
    return this.decrypt({ ciphertext: row.vietmapKeyCiphertext, iv: row.vietmapKeyIv, authTag: row.vietmapKeyAuthTag });
  }

  async testVietmap(candidate?: string) {
    const key = await this.vietmapKey(candidate);
    const url = new URL('https://maps.vietmap.vn/api/autocomplete/v4');
    url.searchParams.set('apikey', key);
    url.searchParams.set('text', '197 Tran Phu');
    url.searchParams.set('display_type', '1');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      const payload: unknown = await response.json();
      if (!response.ok || !Array.isArray(payload)) throw new Error();
      return { success: true, message: 'Kết nối VietMap thành công.' };
    } catch {
      throw new BadRequestException('Không kiểm tra được VietMap. Hãy xác nhận API key có quyền dùng Autocomplete API.');
    }
  }

  private async reserveVietmapRateLimit(userId: string, ipAddress?: string) {
    const ipHash = createHash('sha256').update(ipAddress ?? 'unknown').digest('hex');
    const [userCount, ipCount] = (await this.redis.getClient().eval(
      `local a = redis.call('INCR', KEYS[1]); if a == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; local b = redis.call('INCR', KEYS[2]); if b == 1 then redis.call('EXPIRE', KEYS[2], ARGV[1]) end; return {a, b}`,
      2,
      `logistics:vietmap:rate:${userId}`,
      `logistics:vietmap:rate:ip:${ipHash}`,
      '60',
    )) as [number, number];
    if (Number(userCount) > 30 || Number(ipCount) > 120)
      throw new HttpException('Bạn tìm địa chỉ quá nhanh. Vui lòng thử lại sau một phút.', HttpStatus.TOO_MANY_REQUESTS);
  }

  async suggestVietmap(userId: string, input: string, format: AddressFormat = 'CURRENT', ipAddress?: string) {
    const query = input?.trim().replace(/\s+/g, ' ');
    if (!query || query.length < 2 || query.length > 120)
      throw new BadRequestException('Nhập từ 2 đến 120 ký tự để tìm địa chỉ.');

    const key = await this.vietmapKey().catch(() => {
      throw new ServiceUnavailableException('Gợi ý địa chỉ chưa được cấu hình.');
    });
    const environment = await this.ghnCredentials().then(({ environment }) => environment).catch(() => {
      throw new ServiceUnavailableException('Danh mục địa chỉ GHN chưa được cấu hình.');
    });
    const cacheKey = `logistics:vietmap:suggest:v4:${format}:${environment}:${createHash('sha256').update(query.toLocaleLowerCase('vi')).digest('hex')}`;
    const cached = await this.redis.jGet<ReturnType<LogisticsIntegrationService['mapVietmapSuggestions']>>(cacheKey);
    if (cached) return cached;

    await this.reserveVietmapRateLimit(userId, ipAddress);

    const url = new URL('https://maps.vietmap.vn/api/autocomplete/v4');
    url.searchParams.set('apikey', key);
    url.searchParams.set('text', query);
    url.searchParams.set('display_type', '5');
    let items: VietmapSuggestion[];
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      const payload: unknown = await response.json();
      if (!response.ok || !Array.isArray(payload)) throw new Error();
      items = payload as VietmapSuggestion[];
    } catch {
      throw new ServiceUnavailableException('VietMap hiện chưa trả gợi ý. Bạn có thể nhập địa chỉ thủ công.');
    }
    const suggestions = await this.mapVietmapSuggestions(items, format);
    await this.redis.jSet(cacheKey, suggestions, 300);
    return suggestions;
  }

  private async mapVietmapSuggestions(items: VietmapSuggestion[], format: AddressFormat) {
    const provinces = await this.checkoutAddressProvinces(format);
    const results = await Promise.all(items.slice(0, 10).map(async (item) => {
      const data = format === 'LEGACY' ? item.data_old : item.data_new;
      const refId = data?.ref_id ?? item.ref_id;
      const display = data?.display ?? item.display;
      const detail = data?.address ?? data?.name ?? item.name;
      if (!refId || !display || !detail) return [];
      const boundaries = data?.boundaries ?? item.boundaries;
      const provinceBoundary = boundaries?.find((boundary) => boundary.type === 0);
      const districtBoundary = boundaries?.find((boundary) => boundary.type === 1);
      const wardBoundary = boundaries?.find((boundary) => boundary.type === 2);
      const province = provinces.find((entry) =>
        normalizePlace(entry.name) === normalizePlace(provinceBoundary?.full_name || provinceBoundary?.name || ''),
      );
      const districts = format === 'LEGACY' && province ? await this.checkoutAddressDistricts(province.id) : [];
      const district = districtBoundary && districts.find((entry) => normalizePlace(entry.name) === normalizePlace(districtBoundary.full_name || districtBoundary.name || ''));
      const wards = format === 'LEGACY' && district ? await this.checkoutDistrictWards(district.id) : format === 'CURRENT' && province ? await this.checkoutAddressWards(province.id) : [];
      const ward = wardBoundary ? wards.find((entry) => normalizePlace(entry.name) === normalizePlace(wardBoundary.full_name || wardBoundary.name || '')) : undefined;
      return [{
        refId, display, addressDetail: detail,
        addressFormat: format,
        provinceCode: province?.id ?? null,
        provinceName: province?.name ?? provinceBoundary?.full_name ?? provinceBoundary?.name ?? '',
        districtCode: district?.id ?? null,
        districtName: district?.name ?? districtBoundary?.full_name ?? districtBoundary?.name ?? '',
        wardCode: ward?.id ?? null,
        wardName: ward?.name ?? wardBoundary?.full_name ?? wardBoundary?.name ?? '',
      }];
    }));
    return results.flat();
  }

  async resolveVietmapPlace(refId: string, format: AddressFormat, userId: string, ipAddress?: string) {
    const refid = refId?.trim();
    if (!refid || refid.length > 512 || !/^(auto|geocode):[A-Za-z0-9_-]+$/.test(refid))
      throw new BadRequestException('Địa chỉ VietMap không hợp lệ. Hãy chọn lại gợi ý.');
    const key = await this.vietmapKey().catch(() => {
      throw new ServiceUnavailableException('Gợi ý địa chỉ chưa được cấu hình.');
    });
    const environment = await this.ghnCredentials().then(({ environment }) => environment).catch(() => {
      throw new ServiceUnavailableException('Danh mục địa chỉ GHN chưa được cấu hình.');
    });
    const cacheKey = `logistics:vietmap:place:v3:${format}:${environment}:${createHash('sha256').update(refid).digest('hex')}`;
    const cached = await this.redis.jGet<ReturnType<LogisticsIntegrationService['mapVietmapPlace']>>(cacheKey);
    if (cached) return cached;
    await this.reserveVietmapRateLimit(userId, ipAddress);
    const url = new URL('https://maps.vietmap.vn/api/place/v4');
    url.searchParams.set('apikey', key);
    url.searchParams.set('refid', refid);
    let body: VietmapPlace;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      body = await response.json() as VietmapPlace;
      if (!response.ok || !Number.isFinite(body?.lat) || !Number.isFinite(body?.lng)) throw new Error();
    } catch {
      throw new ServiceUnavailableException('Không lấy được tọa độ địa chỉ từ VietMap. Hãy chọn gợi ý khác hoặc nhập địa chỉ thủ công.');
    }
    const place = await this.mapVietmapPlace(body, format);
    await this.redis.jSet(cacheKey, place, 3600);
    return place;
  }

  private async mapVietmapPlace(place: VietmapPlace, format: AddressFormat) {
    const provinces = await this.checkoutAddressProvinces(format);
    const province = provinces.find((entry) => normalizePlace(entry.name) === normalizePlace(place.city || ''));
    const districts = format === 'LEGACY' && province ? await this.checkoutAddressDistricts(province.id) : [];
    const district = districts.find((entry) => normalizePlace(entry.name) === normalizePlace(place.district || ''));
    const wards = format === 'LEGACY' && district ? await this.checkoutDistrictWards(district.id) : province ? await this.checkoutAddressWards(province.id, format) : [];
    const ward = wards.find((entry) => normalizePlace(entry.name) === normalizePlace(place.ward || ''));
    return {
      display: place.display ?? '',
      addressDetail: place.address || place.name || '',
      addressFormat: format,
      provinceCode: province?.id ?? null,
      provinceName: province?.name ?? place.city ?? '',
      districtCode: district?.id ?? null,
      districtName: district?.name ?? place.district ?? '',
      wardCode: ward?.id ?? null,
      wardName: ward?.name ?? place.ward ?? '',
      latitude: place.lat!,
      longitude: place.lng!,
    };
  }

  async saveVietmap(adminId: string, key: string) {
    const value = key.trim();
    if (!value || value.length > 512) throw new BadRequestException('VietMap API key không hợp lệ.');
    await this.testVietmap(value);
    const encrypted = this.encrypt(value);
    await this.prisma.logisticsIntegrationSettings.upsert({
      where: { id: settingsId },
      create: {
        id: settingsId,
        vietmapKeyCiphertext: encrypted.ciphertext,
        vietmapKeyIv: encrypted.iv,
        vietmapKeyAuthTag: encrypted.authTag,
        updatedByAdminId: adminId,
      },
      update: {
        vietmapKeyCiphertext: encrypted.ciphertext,
        vietmapKeyIv: encrypted.iv,
        vietmapKeyAuthTag: encrypted.authTag,
        updatedByAdminId: adminId,
      },
    });
    return this.adminSettings();
  }

  async removeVietmap(adminId: string) {
    await this.prisma.logisticsIntegrationSettings.updateMany({
      where: { id: settingsId },
      data: { vietmapKeyCiphertext: null, vietmapKeyIv: null, vietmapKeyAuthTag: null, updatedByAdminId: adminId },
    });
    return this.adminSettings();
  }

  private validEnvironment(value: string): GhnEnvironment {
    if (value !== 'STAGING' && value !== 'PRODUCTION') throw new BadRequestException('Môi trường GHN không hợp lệ.');
    return value;
  }

  private async ghnCredentials(input: Partial<GhnCredentials> = {}): Promise<GhnCredentials> {
    const row = await this.row();
    const token = input.token?.trim() || (row?.ghnTokenCiphertext && row.ghnTokenIv && row.ghnTokenAuthTag
      ? this.decrypt({ ciphertext: row.ghnTokenCiphertext, iv: row.ghnTokenIv, authTag: row.ghnTokenAuthTag })
      : '');
    const shopId = input.shopId?.trim() || row?.ghnShopId || '';
    const environment = this.validEnvironment(input.environment ?? row?.ghnEnvironment ?? 'STAGING');
    if (!token || token.length > 512) throw new BadRequestException('Hãy nhập GHN Token hợp lệ.');
    if (!/^\d{1,12}$/.test(shopId)) throw new BadRequestException('GHN Shop ID phải là số.');
    return { token, shopId, environment };
  }

  private ghnBase(environment: GhnEnvironment) {
    return environment === 'STAGING'
      ? 'https://dev-online-gateway.ghn.vn/shiip/public-api/v3'
      : 'https://online-gateway.ghn.vn/shiip/public-api/v3';
  }

  private async shipmentCredentials(environment: GhnEnvironment) {
    const credentials = await this.ghnCredentials();
    if (credentials.environment !== environment) throw new BadRequestException('Môi trường GHN hiện tại khác môi trường của vận đơn. Hãy cấu hình lại để thao tác.');
    if (environment === 'PRODUCTION' && (process.env.NODE_ENV !== 'production' || isDemoDeployment()))
      throw new BadRequestException('Demo chỉ được thao tác GHN Sandbox. Cấu hình GHN Production bị khóa trên demo.');
    return credentials;
  }

  private ghnV2Base(environment: GhnEnvironment) {
    return this.ghnBase(environment).replace(/\/v3$/, '/v2');
  }

  async shipmentRequest<T>(environment: GhnEnvironment, path: string, orderCode: string, body?: Record<string, unknown>): Promise<T> {
    const credentials = await this.shipmentCredentials(environment);
    const url = new URL(`${this.ghnV2Base(environment)}${path}`);
    if (!body) url.searchParams.set('order_code', orderCode);
    try {
      const response = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: { Token: credentials.token, ShopId: credentials.shopId, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10_000),
      });
      const payload = await response.json() as GhnResponse<T>;
      if (!response.ok || payload.code !== 200) throw new Error();
      return payload.data as T;
    } catch {
      throw new ServiceUnavailableException('Không lấy hoặc cập nhật được vận đơn GHN. Hãy kiểm tra cấu hình và thử lại.');
    }
  }

  async getGhnShipment(orderCode: string, environment: GhnEnvironment) {
    const data = await this.shipmentRequest<{
      order_code: string; client_order_code: string; status: string; leadtime?: string | null;
      cod_amount?: number; is_cod_collected?: boolean; is_cod_transferred?: boolean; note?: string;
    }>(environment, '/shipping-order/detail', orderCode);
    if (!data || data.order_code !== orderCode || !data.status) throw new ServiceUnavailableException('GHN trả thông tin vận đơn không hợp lệ.');
    return {
      orderCode: data.order_code, clientOrderCode: data.client_order_code, status: data.status,
      estimatedDeliveryAt: data.leadtime && !Number.isNaN(Date.parse(data.leadtime)) ? new Date(data.leadtime) : null,
      codAmount: typeof data.cod_amount === 'number' ? data.cod_amount : null,
      codCollected: typeof data.is_cod_collected === 'boolean' ? data.is_cod_collected : null,
      codTransferred: typeof data.is_cod_transferred === 'boolean' ? data.is_cod_transferred : null,
      note: data.note ?? '',
    };
  }

  async getGhnFees(orderCode: string, environment: GhnEnvironment) {
    const data = await this.shipmentRequest<{ order_code: string; detail: Record<string, number> }>(environment, '/shipping-order/soc', orderCode);
    if (!data || data.order_code !== orderCode || !data.detail) throw new ServiceUnavailableException('GHN trả thông tin phí không hợp lệ.');
    return Object.fromEntries(Object.entries(data.detail).filter(([, value]) => typeof value === 'number'));
  }

  async getGhnPrintUrl(orderCode: string, environment: GhnEnvironment, size: 'A5' | '80x80' | '52x70') {
    const data = await this.shipmentRequest<{ token?: string }>(environment, '/a5/gen-token', orderCode, { order_codes: [orderCode] });
    if (!data?.token || !/^[a-zA-Z0-9-]+$/.test(data.token)) throw new ServiceUnavailableException('GHN chưa cấp phiếu in cho vận đơn này.');
    const path = { A5: 'printA5', '80x80': 'print80x80', '52x70': 'print52x70' }[size];
    const host = environment === 'STAGING' ? 'dev-online-gateway.ghn.vn' : 'online-gateway.ghn.vn';
    return { url: `https://${host}/a5/public-api/${path}?token=${encodeURIComponent(data.token)}` };
  }

  async updateGhnNote(orderCode: string, environment: GhnEnvironment, note: string) {
    await this.shipmentRequest<null>(environment, '/shipping-order/update', orderCode, { order_code: orderCode, note });
  }

  async updateGhnCod(orderCode: string, environment: GhnEnvironment, codAmount: number) {
    if (!Number.isInteger(codAmount) || codAmount < 0 || codAmount > 5_000_000) throw new BadRequestException('COD GHN phải từ 0 đến 5.000.000đ.');
    await this.shipmentRequest<null>(environment, '/shipping-order/updateCOD', orderCode, { order_code: orderCode, cod_amount: codAmount });
  }

  async returnGhnShipment(orderCode: string, environment: GhnEnvironment) {
    const result = await this.shipmentRequest<Array<{ order_code: string; result: boolean }>>(environment, '/switch-status/return', orderCode,
      { order_codes: [orderCode], note: 'Yêu cầu hoàn hàng từ PNTECH Admin' });
    if (!result?.some((item) => item.order_code === orderCode && item.result)) throw new BadRequestException('GHN không chấp nhận yêu cầu hoàn hàng cho trạng thái hiện tại.');
  }

  async redeliverGhnShipment(orderCode: string, environment: GhnEnvironment) {
    const result = await this.shipmentRequest<Array<{ order_code: string; result: boolean }>>(environment, '/switch-status/storing', orderCode,
      { order_codes: [orderCode], note: 'Yêu cầu giao lại từ PNTECH Admin' });
    if (!result?.some((item) => item.order_code === orderCode && item.result)) throw new BadRequestException('GHN không chấp nhận yêu cầu giao lại cho trạng thái hiện tại.');
  }

  private async ghnGet<T>(credentials: GhnCredentials, path: string, params: Record<string, string> = {}) {
    const url = new URL(`${this.ghnBase(credentials.environment)}${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    try {
      const response = await fetch(url, {
        headers: { Token: credentials.token, ShopId: credentials.shopId },
        signal: AbortSignal.timeout(10_000),
      });
      const payload = await response.json() as GhnResponse<T>;
      if (!response.ok || payload.code !== 200) throw new Error();
      return payload.data;
    } catch {
      throw new BadRequestException('Không kết nối được GHN. Hãy kiểm tra Token, Shop ID, môi trường hoặc IP whitelist.');
    }
  }

  private async ghnLegacyGet<T>(credentials: GhnCredentials, path: string, params: Record<string, string> = {}) {
    const url = new URL(`${this.ghnV2Base(credentials.environment).replace(/\/v2$/, '')}${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    try {
      const response = await fetch(url, { headers: { Token: credentials.token, ShopId: credentials.shopId }, signal: AbortSignal.timeout(10_000) });
      const payload = await response.json() as GhnResponse<T>;
      if (!response.ok || payload.code !== 200) throw new Error();
      return payload.data;
    } catch {
      throw new BadRequestException('Không tải được danh mục địa chỉ GHN cũ. Hãy kiểm tra cấu hình GHN.');
    }
  }

  private async checkoutProvinces() {
    const credentials = await this.ghnCredentials();
    const key = `logistics:ghn:addresses:${credentials.environment}:provinces`;
    const cached = await this.redis.jGet<Array<{ id: string; name: string }>>(key);
    if (cached) return cached;
    const rows = await this.ghnGet<GhnProvince[]>(credentials, '/master-data/province/all', { offset: '0', limit: '200' });
    if (!Array.isArray(rows)) throw new ServiceUnavailableException('GHN chưa trả danh sách tỉnh/thành hợp lệ.');
    const provinces = rows.filter((row) => row.status === undefined || row.status === 1).map(({ _id, name }) => ({ id: String(_id), name }));
    await this.redis.jSet(key, provinces, GHN_ADDRESS_CACHE_TTL_SECONDS);
    return provinces;
  }

  async checkoutAddressProvinces(format: AddressFormat = 'CURRENT') {
    if (format === 'CURRENT') return this.checkoutProvinces();
    const credentials = await this.ghnCredentials();
    const key = `logistics:ghn:addresses:${credentials.environment}:legacy:provinces`;
    const cached = await this.redis.jGet<Array<{ id: string; name: string }>>(key);
    if (cached) return cached;
    const rows = await this.ghnLegacyGet<GhnLegacyProvince[]>(credentials, '/master-data/province');
    if (!Array.isArray(rows)) throw new ServiceUnavailableException('GHN chưa trả danh sách tỉnh/thành cũ hợp lệ.');
    const result = rows.filter((row) => row.Status === undefined || row.Status === 1).map((row) => ({ id: String(row.ProvinceID), name: row.ProvinceName }));
    await this.redis.jSet(key, result, GHN_ADDRESS_CACHE_TTL_SECONDS);
    return result;
  }

  async checkoutAddressDistricts(provinceCode: string) {
    if (!/^\d{1,12}$/.test(provinceCode)) throw new BadRequestException('Tỉnh/thành giao hàng không hợp lệ.');
    const credentials = await this.ghnCredentials();
    const key = `logistics:ghn:addresses:${credentials.environment}:legacy:districts:${provinceCode}`;
    const cached = await this.redis.jGet<Array<{ id: string; name: string }>>(key);
    if (cached) return cached;
    if (!(await this.checkoutAddressProvinces('LEGACY')).some((province) => province.id === provinceCode)) throw new BadRequestException('Tỉnh/thành không có trong danh mục GHN cũ.');
    const rows = await this.ghnLegacyGet<GhnDistrict[]>(credentials, '/master-data/district', { province_id: provinceCode });
    if (!Array.isArray(rows)) throw new ServiceUnavailableException('GHN chưa trả danh sách quận/huyện hợp lệ.');
    const result = rows.filter((row) => row.Status === undefined || row.Status === 1).map((row) => ({ id: String(row.DistrictID), name: row.DistrictName }));
    await this.redis.jSet(key, result, GHN_ADDRESS_CACHE_TTL_SECONDS);
    return result;
  }

  async checkoutDistrictWards(districtCode: string) {
    if (!/^\d{1,12}$/.test(districtCode)) throw new BadRequestException('Quận/huyện giao hàng không hợp lệ.');
    const credentials = await this.ghnCredentials();
    const key = `logistics:ghn:addresses:${credentials.environment}:legacy:wards:${districtCode}`;
    const cached = await this.redis.jGet<Array<{ id: string; name: string }>>(key);
    if (cached) return cached;
    const rows = await this.ghnLegacyGet<GhnLegacyWard[]>(credentials, '/master-data/ward', { district_id: districtCode });
    if (!Array.isArray(rows)) throw new ServiceUnavailableException('GHN chưa trả danh sách phường/xã hợp lệ.');
    const result = rows.filter((row) => row.Status === undefined || row.Status === 1).map((row) => ({ id: String(row.WardCode), name: row.WardName }));
    await this.redis.jSet(key, result, GHN_ADDRESS_CACHE_TTL_SECONDS);
    return result;
  }

  async checkoutAddressWards(provinceCode: string, format: AddressFormat = 'CURRENT') {
    if (format === 'LEGACY') throw new BadRequestException('Địa chỉ cũ cần chọn quận/huyện trước khi tải phường/xã.');
    if (!/^\d{1,12}$/.test(provinceCode)) throw new BadRequestException('Tỉnh/thành giao hàng không hợp lệ.');
    const credentials = await this.ghnCredentials();
    const key = `logistics:ghn:addresses:${credentials.environment}:wards:${provinceCode}`;
    const cached = await this.redis.jGet<Array<{ id: string; name: string }>>(key);
    if (cached) return cached;
    const provinces = await this.checkoutProvinces();
    if (!provinces.some((province) => province.id === provinceCode)) throw new BadRequestException('Tỉnh/thành không có trong danh mục GHN.');
    const rows = await this.ghnGet<GhnWard[]>(credentials, '/master-data/ward/all-by-province-id', {
      province_id: provinceCode, offset: '0', limit: '200',
    });
    if (!Array.isArray(rows)) throw new ServiceUnavailableException('GHN chưa trả danh sách phường/xã hợp lệ.');
    const wards = rows.filter((row) => row.status === undefined || row.status === 1).map(({ _id, name }) => ({ id: String(_id), name }));
    await this.redis.jSet(key, wards, GHN_ADDRESS_CACHE_TTL_SECONDS);
    return wards;
  }

  async resolveCheckoutAddress(provinceCode: string, wardCode: string, format: AddressFormat = 'CURRENT', districtCode?: string | null) {
    const provinces = await this.checkoutAddressProvinces(format);
    const province = provinces.find((item) => item.id === provinceCode);
    if (!province) throw new BadRequestException('Tỉnh/thành không có trong danh mục GHN.');
    const districts = format === 'LEGACY' ? await this.checkoutAddressDistricts(provinceCode) : [];
    const district = format === 'LEGACY' ? districts.find((item) => item.id === districtCode) : undefined;
    if (format === 'LEGACY' && !district) throw new BadRequestException('Quận/huyện không thuộc tỉnh/thành đã chọn trên GHN.');
    const wards = format === 'LEGACY' ? await this.checkoutDistrictWards(district!.id) : await this.checkoutAddressWards(provinceCode);
    const ward = wards.find((item) => item.id === wardCode);
    if (!ward) throw new BadRequestException(format === 'LEGACY' ? 'Phường/xã không thuộc quận/huyện đã chọn trên GHN.' : 'Phường/xã không thuộc tỉnh/thành đã chọn trên GHN.');
    return { addressFormat: format, provinceCode: province.id, provinceName: province.name, districtCode: district?.id ?? null, districtName: district?.name ?? null, wardCode: ward.id, wardName: ward.name };
  }

  async previewGhn(input: {
    addressFormat?: AddressFormat; provinceName: string; districtName?: string | null; wardName: string; address: string; receiverName: string; receiverPhone: string;
    paymentMethod: 'COD' | 'VNPAY'; items: GhnPreviewItem[]; subtotal: number; codAmount?: number;
  }) {
    const result = await this.sendGhn(input, 'preview');
    return { shippingFee: result.totalFee, expectedDeliveryTime: result.expectedDeliveryTime };
  }

  async createGhnShipment(input: Parameters<LogisticsIntegrationService['previewGhn']>[0] & {
    clientOrderCode: string; codAmount: number;
  }) {
    const result = await this.sendGhn(input, 'create');
    if (!result.orderCode) throw new ServiceUnavailableException('GHN chưa trả mã vận đơn. Vui lòng thử lại.');
    return result;
  }

  async cancelGhnShipment(orderCode: string, environment: GhnEnvironment) {
    const credentials = await this.shipmentCredentials(environment);
    const url = `${this.ghnBase(credentials.environment).replace(/\/v3$/, '/v2')}/switch-status/cancel`;
    try {
      const response = await fetch(url, {
        method: 'POST', headers: { Token: credentials.token, ShopId: credentials.shopId, 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_codes: [orderCode], reason_code: 'GHN-CANCEL-OTHER', reason: 'Hủy theo yêu cầu quản trị đơn hàng PNTECH' }),
        signal: AbortSignal.timeout(10000),
      });
      const payload = await response.json() as GhnResponse<Array<{ order_code: string; result: boolean }>>;
      if (!response.ok || payload.code !== 200 || !payload.data?.some((item) => item.order_code === orderCode && item.result)) throw new Error();
      return { cancelled: true };
    } catch {
      throw new ServiceUnavailableException('GHN chưa xác nhận hủy vận đơn. Kiểm tra trạng thái trên GHN trước khi thử lại.');
    }
  }

  private async sendGhn(input: Parameters<LogisticsIntegrationService['previewGhn']>[0] & {
    clientOrderCode?: string; codAmount?: number;
  }, action: 'preview' | 'create') {
    const credentials = await this.ghnCredentials();
    if (credentials.environment === 'PRODUCTION' && (process.env.NODE_ENV !== 'production' || isDemoDeployment()))
      throw new BadRequestException('Demo chỉ được báo phí và tạo vận đơn trên GHN Sandbox.');
    const format = input.addressFormat ?? 'CURRENT';
    const locationKey = `logistics:ghn:location:${format}:${credentials.environment}:${normalizePlace(input.provinceName)}:${normalizePlace(input.districtName ?? '')}:${normalizePlace(input.wardName)}`;
    let location = await this.redis.jGet<{ provinceName: string; districtName: string | null; wardName: string }>(locationKey);
    if (!location) {
      if (format === 'LEGACY') {
        const provinces = await this.checkoutAddressProvinces('LEGACY');
        const province = provinces.find((entry) => normalizePlace(entry.name) === normalizePlace(input.provinceName));
        if (!province) throw new BadRequestException('GHN chưa hỗ trợ tỉnh/thành giao hàng này.');
        const districts = await this.checkoutAddressDistricts(province.id);
        const district = districts.find((entry) => normalizePlace(entry.name) === normalizePlace(input.districtName ?? ''));
        if (!district) throw new BadRequestException('GHN chưa hỗ trợ quận/huyện giao hàng này.');
        const wards = await this.checkoutDistrictWards(district.id);
        const ward = wards.find((entry) => normalizePlace(entry.name) === normalizePlace(input.wardName));
        if (!ward) throw new BadRequestException('GHN chưa hỗ trợ phường/xã giao hàng này.');
        location = { provinceName: province.name, districtName: district.name, wardName: ward.name };
      } else {
        const provinceList = await this.ghnGet<GhnProvince[]>(credentials, '/master-data/province/all', { offset: '0', limit: '200' });
        const province = provinceList?.find((entry) => normalizePlace(entry.name) === normalizePlace(input.provinceName));
        if (!province) throw new BadRequestException('GHN chưa hỗ trợ tỉnh/thành giao hàng này.');
        const wards = await this.ghnGet<GhnWard[]>(credentials, '/master-data/ward/all-by-province-id', { province_id: String(province._id), offset: '0', limit: '200' });
        const ward = wards?.find((entry) => normalizePlace(entry.name) === normalizePlace(input.wardName));
        if (!ward) throw new BadRequestException('GHN chưa hỗ trợ phường/xã giao hàng này.');
        location = { provinceName: province.name, districtName: null, wardName: ward.name };
      }
      await this.redis.jSet(locationKey, location, 86400);
    }
    const weight = input.items.reduce((sum, item) => sum + item.weight * item.quantity, 0);
    if (weight <= 0 || weight > 50000) throw new BadRequestException('Tổng khối lượng kiện hàng vượt giới hạn 50 kg của GHN.');
    const parcelCount = input.items.reduce((sum, item) => sum + item.quantity, 0);
    const serviceType = parcelCount > 1 || weight >= 20000 ? 5 : 2;
    const url = `${this.ghnBase(credentials.environment).replace(/\/v3$/, '/v2')}/shipping-order/${action}`;
    const body = {
      payment_type_id: 1, required_note: 'CHOXEMHANGKHONGTHU',
      to_name: input.receiverName, to_phone: input.receiverPhone,
      to_address: input.address, to_ward_name: location.wardName, to_province_name: location.provinceName,
      ...(format === 'LEGACY' ? { to_district_name: location.districtName } : {}),
      is_new_to_address: format === 'CURRENT',
      weight, length: Math.max(...input.items.map((item) => item.length)),
      width: Math.max(...input.items.map((item) => item.width)),
      height: Math.max(...input.items.map((item) => item.height)),
      service_type_id: serviceType,
      cod_amount: action === 'create' ? Math.round(input.codAmount ?? 0) : input.paymentMethod === 'COD' ? Math.round(input.codAmount ?? input.subtotal) : 0,
      ...(action === 'create' ? { client_order_code: input.clientOrderCode } : {}),
      insurance_value: Math.min(Math.round(input.subtotal), 5000000),
      items: input.items.map((item) => ({
        name: item.name.slice(0, 512), quantity: item.quantity, price: Math.round(item.price),
        weight: item.weight, length: item.length, width: item.width, height: item.height,
      })),
    };
    try {
      const response = await fetch(url, {
        method: 'POST', headers: { Token: credentials.token, ShopId: credentials.shopId, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
      });
      const payload = await response.json() as GhnResponse<{ order_code?: string; total_fee: number; expected_delivery_time?: string }>;
      if (!response.ok || payload.code !== 200 || !Number.isInteger(payload.data?.total_fee) || payload.data!.total_fee < 0) throw new Error();
      return { orderCode: payload.data!.order_code ?? '', totalFee: payload.data!.total_fee,
        expectedDeliveryTime: payload.data!.expected_delivery_time ?? null, environment: credentials.environment };
    } catch {
      throw new ServiceUnavailableException(action === 'preview'
        ? 'GHN chưa báo được phí cho địa chỉ và kiện hàng này. Vui lòng kiểm tra địa chỉ hoặc thử lại.'
        : 'GHN chưa xác nhận vận đơn. Có thể thử lại bằng cùng mã đơn mà không tạo trùng.');
    }
  }

  async testGhn(input: Partial<GhnCredentials>) {
    const credentials = await this.ghnCredentials(input);
    const provinces = await this.ghnGet<GhnProvince[]>(credentials, '/master-data/province/all', { offset: '0', limit: '200' });
    if (!Array.isArray(provinces)) throw new BadRequestException('GHN chưa trả danh sách tỉnh/thành hợp lệ.');
    return {
      success: true,
      message: 'Kết nối GHN thành công.',
      provinces: provinces.filter((province) => province.status === undefined || province.status === 1).map(({ _id, name }) => ({ id: _id, name })),
    };
  }

  async ghnWards(input: Partial<GhnCredentials> & { provinceId: number }) {
    if (!Number.isInteger(input.provinceId) || input.provinceId <= 0) throw new BadRequestException('Tỉnh/thành lấy hàng không hợp lệ.');
    const credentials = await this.ghnCredentials(input);
    const wards = await this.ghnGet<GhnWard[]>(credentials, '/master-data/ward/all-by-province-id', {
      province_id: String(input.provinceId), offset: '0', limit: '200',
    });
    if (!Array.isArray(wards)) throw new BadRequestException('GHN chưa trả danh sách phường/xã hợp lệ.');
    return wards.filter((ward) => ward.status === undefined || ward.status === 1).map(({ _id, name }) => ({ id: _id, name }));
  }

  async saveGhn(adminId: string, input: GhnCredentials & {
    originProvinceId: number; originProvinceName: string; originWardId: number; originWardName: string;
  }) {
    const credentials = await this.ghnCredentials(input);
    if (!Number.isInteger(input.originProvinceId) || !Number.isInteger(input.originWardId) || input.originProvinceId <= 0 || input.originWardId <= 0)
      throw new BadRequestException('Hãy chọn tỉnh/thành và phường/xã lấy hàng từ danh sách GHN.');
    const { provinces } = await this.testGhn(credentials);
    const province = provinces.find((item) => item.id === input.originProvinceId);
    if (!province) throw new BadRequestException('Tỉnh/thành lấy hàng không có trong danh sách GHN.');
    const wards = await this.ghnWards({ ...credentials, provinceId: province.id });
    const ward = wards.find((item) => item.id === input.originWardId);
    if (!ward) throw new BadRequestException('Phường/xã lấy hàng không thuộc tỉnh/thành đã chọn trên GHN.');
    const encrypted = this.encrypt(credentials.token);
    await this.prisma.logisticsIntegrationSettings.upsert({
      where: { id: settingsId },
      create: {
        id: settingsId,
        ghnTokenCiphertext: encrypted.ciphertext,
        ghnTokenIv: encrypted.iv,
        ghnTokenAuthTag: encrypted.authTag,
        ghnShopId: credentials.shopId,
        ghnEnvironment: credentials.environment,
        ghnOriginProvinceId: input.originProvinceId,
        ghnOriginProvinceName: province.name,
        ghnOriginWardId: input.originWardId,
        ghnOriginWardName: ward.name,
        updatedByAdminId: adminId,
      },
      update: {
        ghnTokenCiphertext: encrypted.ciphertext,
        ghnTokenIv: encrypted.iv,
        ghnTokenAuthTag: encrypted.authTag,
        ghnShopId: credentials.shopId,
        ghnEnvironment: credentials.environment,
        ghnOriginProvinceId: input.originProvinceId,
        ghnOriginProvinceName: province.name,
        ghnOriginWardId: input.originWardId,
        ghnOriginWardName: ward.name,
        updatedByAdminId: adminId,
      },
    });
    return this.adminSettings();
  }

  async removeGhn(adminId: string) {
    await this.prisma.logisticsIntegrationSettings.updateMany({
      where: { id: settingsId },
      data: {
        ghnTokenCiphertext: null, ghnTokenIv: null, ghnTokenAuthTag: null,
        ghnWebhookSecretCiphertext: null, ghnWebhookSecretIv: null, ghnWebhookSecretAuthTag: null,
        ghnShopId: null, ghnOriginProvinceId: null, ghnOriginProvinceName: null,
        ghnOriginWardId: null, ghnOriginWardName: null, updatedByAdminId: adminId,
      },
    });
    return this.adminSettings();
  }

  async createGhnWebhookSecret(adminId: string) {
    const secret = randomBytes(32).toString('base64url');
    const encrypted = this.encrypt(secret);
    await this.prisma.logisticsIntegrationSettings.upsert({
      where: { id: settingsId },
      create: {
        id: settingsId,
        ghnWebhookSecretCiphertext: encrypted.ciphertext,
        ghnWebhookSecretIv: encrypted.iv,
        ghnWebhookSecretAuthTag: encrypted.authTag,
        updatedByAdminId: adminId,
      },
      update: {
        ghnWebhookSecretCiphertext: encrypted.ciphertext,
        ghnWebhookSecretIv: encrypted.iv,
        ghnWebhookSecretAuthTag: encrypted.authTag,
        updatedByAdminId: adminId,
      },
    });
    return { secret, message: 'Đã tạo secret webhook GHN. Hãy sao chép và lưu vào cấu hình callback GHN; secret chỉ hiển thị một lần.' };
  }

  async handleGhnWebhook(input: unknown, suppliedSecret?: string) {
    const row = await this.row();
    if (!row?.ghnWebhookSecretCiphertext || !row.ghnWebhookSecretIv || !row.ghnWebhookSecretAuthTag || !suppliedSecret)
      throw new UnauthorizedException('Webhook GHN chưa được cấu hình xác thực.');
    const expected = this.decrypt({
      ciphertext: row.ghnWebhookSecretCiphertext,
      iv: row.ghnWebhookSecretIv,
      authTag: row.ghnWebhookSecretAuthTag,
    });
    const expectedBuffer = Buffer.from(expected);
    const suppliedBuffer = Buffer.from(suppliedSecret);
    if (expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer))
      throw new UnauthorizedException('Webhook GHN không được xác thực.');

    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new BadRequestException('Payload webhook GHN không hợp lệ.');
    const payload = input as Record<string, unknown>;
    const type = typeof payload.Type === 'string' ? payload.Type.trim().toLowerCase() : '';
    const orderCode = typeof payload.OrderCode === 'string' ? payload.OrderCode.trim() : '';
    // GHN status codes are lowercase snake_case (for example ready_to_pick).
    // Store them in that canonical form so webhook updates match create/sync data.
    const status = typeof payload.Status === 'string' ? payload.Status.trim().toLowerCase() : '';
    const shopId = String(payload.ShopID ?? '').trim();
    if (!type || !orderCode || !status || !/^\d{1,12}$/.test(shopId))
      throw new BadRequestException('Payload webhook GHN thiếu Type, OrderCode, Status hoặc ShopID.');

    // GHN sends callbacks for multiple event types. Only order creation/status changes affect our shipment state.
    if (type !== 'create' && type !== 'switch_status') return { success: true, ignored: true };
    if (!row.ghnShopId || shopId !== row.ghnShopId) return { success: true, ignored: true };

    const shipment = await this.prisma.orderShipment.findFirst({
      where: { provider: 'GHN', externalId: orderCode, environment: row.ghnEnvironment },
      select: { id: true, orderId: true, status: true, order: { select: { orderCode: true } } },
    });
    if (!shipment) return { success: true, ignored: true };
    const clientOrderCode = typeof payload.ClientOrderCode === 'string' ? payload.ClientOrderCode.trim() : '';
    if (clientOrderCode && clientOrderCode !== shipment.order.orderCode) return { success: true, ignored: true };

    const lastSyncedAt = new Date();
    const dedupeKey = `shipment:${shipment.id}:${randomBytes(8).toString('hex')}`;
    const needsAttention = /(cancel|fail|return|exception|error)/.test(status);
    let changed = false;
    if (shipment.status !== status) changed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.orderShipment.updateMany({
        where: { id: shipment.id, status: shipment.status },
        data: { status, lastSyncedAt, lastError: null },
      });
      if (!result.count) return false;
      await tx.orderEvent.create({ data: { orderId: shipment.orderId, type: 'SHIPMENT_STATUS_CHANGED', source: 'GHN',
        message: `GHN cập nhật vận đơn ${orderCode}: ${shipment.status} → ${status}.`,
        metadata: { provider: 'GHN', externalId: orderCode, from: shipment.status, to: status } } });
      await this.notifications.recordForAdmins(tx, {
        type: needsAttention ? 'ORDER_ISSUE' : 'SHIPMENT_STATUS',
        title: needsAttention ? `GHN cần xử lý vận đơn ${shipment.order.orderCode}` : `GHN cập nhật vận đơn ${shipment.order.orderCode}`,
        body: `${shipment.status} → ${status}`,
        href: `/admin/orders/${shipment.orderId}`,
        dedupeKey,
      });
      return true;
    }); else await this.prisma.orderShipment.update({ where: { id: shipment.id }, data: { lastSyncedAt, lastError: null } });
    if (changed) void this.notifications.publishDedupeKey(dedupeKey).catch(() => undefined);
    if (changed) this.chatGateway.emitShipmentUpdate({ orderId: shipment.orderId, orderCode: shipment.order.orderCode,
      provider: 'GHN', externalId: orderCode, status, lastSyncedAt });
    return { success: true, updated: changed };
  }
}
