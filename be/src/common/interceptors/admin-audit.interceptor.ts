import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { from, Observable } from 'rxjs';
import { concatMap } from 'rxjs/operators';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { ROLES_KEY } from 'src/common/constants/auth.constant';
import { getClientIp } from 'src/common/utils/client-ip.util';

type AdminRequest = Request & { user?: { userId?: string; role?: string }; requestId?: string };

const resourceForPath = (path: string) => {
  if (/\/orders?(\/|$)/i.test(path)) return 'ORDER';
  if (/^\/logistics\/admin\/(?:settings|shipping-fallback-fees|ahamove|ghn|vietmap)(?:\/|$)/i.test(path)) return 'SETTINGS';
  if (/\/shipments?(\/|$)/i.test(path)) return 'SHIPMENT';
  if (/\/inventory|\/stock|\/warehouse/i.test(path)) return 'INVENTORY';
  if (/\/products?(\/|$)/i.test(path)) return 'PRODUCT';
  if (/\/post-categories(\/|$)/i.test(path)) return 'POST_CATEGORY';
  if (/\/post-tags(\/|$)/i.test(path)) return 'POST_TAG';
  if (/\/posts?(\/|$)/i.test(path)) return 'POST';
  if (/\/categories?(\/|$)/i.test(path)) return 'CATEGORY';
  if (/\/brands?(\/|$)/i.test(path)) return 'BRAND';
  if (/\/product-types?(\/|$)/i.test(path)) return 'PRODUCT_TYPE';
  if (/\/specification/i.test(path)) return 'SPECIFICATION';
  if (/\/consultation/i.test(path)) return 'CONSULTATION';
  if (/\/users?(\/|$)|\/admins?(\/|$)/i.test(path)) return 'USER';
  if (/\/chat|\/conversation/i.test(path)) return 'CHAT';
  if (/\/notification/i.test(path)) return 'NOTIFICATION';
  if (/\/auth\//i.test(path)) return 'USER';
  if (/\/settings|\/integration|\/telegram-settings|\/facebook/i.test(path)) return 'SETTINGS';
  return 'OTHER';
};

const operationFor = (path: string, method: string, resourceType: string) => {
  if (/\/orders\/[^/]+\/shipment\/sync$/.test(path)) return 'Đồng bộ trạng thái vận đơn từ hãng';
  if (/\/orders\/[^/]+\/shipment\/retry-ahamove$/.test(path)) return 'Tạo chuyến AhaMove thay thế';
  const shipmentAction = path.match(/\/orders\/[^/]+\/shipment\/(cancel|return|redeliver|cod)$/)?.[1];
  if (shipmentAction) return ({ cancel: 'Hủy vận đơn', return: 'Yêu cầu hoàn hàng', redeliver: 'Yêu cầu giao lại', cod: 'Cập nhật tiền thu hộ COD' } as const)[shipmentAction];
  if (/\/orders\/[^/]+\/shipment$/.test(path)) return 'Tạo vận đơn';
  if (/\/orders\/[^/]+\/shipping-provider$/.test(path)) return 'Chọn đơn vị vận chuyển';
  if (/\/orders\/[^/]+\/shipping-address$/.test(path)) return 'Cập nhật địa chỉ vận chuyển nội bộ';
  if (/\/logistics\/admin\/shipping-fallback-fees$/.test(path)) return 'Cập nhật phí giao hàng dự phòng theo tỉnh';
  const integration = path.match(/\/logistics\/admin\/(ahamove|ghn|vietmap)(?:\/(webhook-secret))?$/);
  if (integration) {
    const name = integration[1] === 'ahamove' ? 'AhaMove' : integration[1] === 'ghn' ? 'GHN' : 'VietMap';
    if (integration[2]) return `Tạo secret webhook ${name}`;
    return method === 'DELETE' ? `Ngắt kết nối ${name}` : `Cập nhật cấu hình ${name}`;
  }
  const verbs: Record<string, string> = { POST: 'Tạo', PUT: 'Cập nhật', PATCH: 'Cập nhật', DELETE: 'Xóa' };
  const resources: Record<string, string> = { USER: 'tài khoản', ORDER: 'đơn hàng', SHIPMENT: 'vận đơn', PRODUCT: 'sản phẩm', POST: 'bài viết', POST_CATEGORY: 'danh mục bài viết', POST_TAG: 'thẻ bài viết', CATEGORY: 'danh mục sản phẩm', BRAND: 'thương hiệu', PRODUCT_TYPE: 'loại sản phẩm', SPECIFICATION: 'thông số kỹ thuật', CONSULTATION: 'yêu cầu tư vấn', CHAT: 'hội thoại', NOTIFICATION: 'thông báo', INVENTORY: 'tồn kho', SETTINGS: 'cấu hình', OTHER: 'dữ liệu' };
  return `${verbs[method] ?? 'Thao tác'} ${resources[resourceType] ?? 'dữ liệu'}`;
};

const resourceIdFor = (request: AdminRequest, result: unknown): string | null => {
  const params = request.params as Record<string, string | undefined>;
  const fromParams = params.id ?? params.orderId ?? params.productId ?? params.conversationId ?? params.variantId;
  if (fromParams) return fromParams;
  if (result && typeof result === 'object') {
    const value = result as Record<string, unknown>;
    const nested = value.data && typeof value.data === 'object' ? value.data as Record<string, unknown> : value;
    const id = nested.id ?? nested.orderId ?? nested.productId ?? nested.conversationId;
    if (typeof id === 'string') return id;
  }
  return null;
};

const auditableInputFields = new Set([
  'name', 'slug', 'status', 'sortOrder', 'parentId', 'categoryIds', 'tagIds', 'kind', 'brandId', 'productTypeId',
  'price', 'pricingMode', 'condition', 'inventoryMode', 'variantId', 'warehouseId', 'type', 'quantity', 'direction',
  'serviceName', 'serviceSlug', 'internalNote', 'lowStockThreshold', 'enabled', 'provider', 'paymentMethod',
  'shippingProvider', 'codAmount', 'emailStatus', 'title', 'excerpt', 'productId', 'mainPostId',
  'googleClientId', 'smtpHost', 'smtpPort', 'smtpUser', 'smtpFrom', 'botToken', 'groupId', 'vnpayTmnCode',
  'vnpayUrl', 'vietmapApiKey', 'ghnToken', 'ghnShopId', 'ahamoveApiKey', 'apiDomain', 'mobile',
]);

function changedFieldNames(body: unknown): string[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
  return Object.keys(body as Record<string, unknown>).filter((field) => auditableInputFields.has(field)).sort();
}

@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AdminAuditInterceptor.name);

  constructor(private readonly prisma: PrismaService, private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const method = request.method.toUpperCase();
    const actorId = request.user?.userId;
    const allowedRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!actorId || request.user?.role !== 'ADMIN' || !allowedRoles?.includes('ADMIN') || ['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      return next.handle();
    }

    const path = (request.originalUrl ?? request.url).split('?', 1)[0].replace(/^\/api\/v\d+/, '');
    if (/^\/chat\/admin\/conversations\/[^/]+\/(?:claim|control-mode|transfer(?:\/accept)?)$/.test(path)) return next.handle();
    // GHN lookup endpoints use POST only to send credentials; they do not mutate shipments.
    if (/^\/logistics\/admin\/ghn\/(?:provinces|wards)$/.test(path)) return next.handle();
    if (/^\/admin\/orders\/[^/]+\/shipping-confirmation\/quotes?$/.test(path)) return next.handle();
    // Account endpoints already write richer before/after snapshots in their transaction.
    const hasDetailedAccountAudit = path === '/admin/users/admins' || /\/admin\/users\/[^/]+\/[^/]+\/status$/.test(path);
    if (hasDetailedAccountAudit) return next.handle();
    // Stock changes write a transaction-bound, field-level audit record in InventoryAdminService.
    if (path === '/admin/inventory/movements' && method === 'POST') return next.handle();
    // Order status changes write their before/after business state in OrderService.
    if (/^\/admin\/orders\/[^/]+\/status$/.test(path) && method === 'PATCH') return next.handle();
    // VNPay reconciliation records its authoritative result and payment state in PaymentService.
    if (/^\/admin\/orders\/[^/]+\/reconcile-payment$/.test(path) && method === 'POST') return next.handle();
    // Consultation edits record status and note-change metadata in ConsultationAdminService.
    if (/^\/admin\/consultations\/[^/]+$/.test(path) && method === 'PATCH') return next.handle();
    // Product CRUD writes catalog snapshots from ProductService in the same transaction.
    if (/^\/admin\/catalog\/products(?:\/[^/]+)?$/.test(path) && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next.handle();
    // Product intro post ordering records before/after titles in PostService.
    if (/^\/admin\/catalog\/products\/[^/]+\/intro-posts$/.test(path) && method === 'PUT') return next.handle();
    // Review moderation writes a product and visibility before/after snapshot in ProductReviewService.
    if (/^\/admin\/product-reviews\/[^/]+\/visibility$/.test(path) && method === 'PATCH') return next.handle();
  if (/^\/admin\/catalog\/products\/[^/]+\/intro-posts$/.test(path) && method === 'PUT') return next.handle();
    // Post CRUD writes semantic content snapshots from PostService in the same transaction.
    if (/^\/admin\/posts(?:\/[^/]+)?$/.test(path) && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next.handle();
    // Article taxonomy CRUD writes before/after names, slugs and statuses in PostService.
    if (/^\/admin\/post-(?:categories|tags)(?:\/[^/]+)?$/.test(path) && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next.handle();
    if (/\/test(?:\/|$)/i.test(path) || /\/admin\/notifications\/(?:read-all|[^/]+\/read)$/.test(path)) return next.handle();

    const resourceType = resourceForPath(path);
    const action = `ADMIN_${resourceType}_${method}`;
    const operation = operationFor(path, method, resourceType);
    const route = path.replace(/\/[a-zA-Z0-9_-]{12,}(?=\/|$)/g, '/:id');
    const ip = getClientIp(request);
    const fields = changedFieldNames(request.body);

    return next.handle().pipe(concatMap((result) => from((async () => {
      try {
        await this.prisma.auditLog.create({
          data: {
            userId: actorId,
            action,
            resourceType,
            resourceId: resourceIdFor(request, result),
            ip,
            after: { operation, method, endpoint: route, result: 'SUCCEEDED', changedFields: fields },
          },
        });
      } catch (error) {
        // Audit storage must never turn a successful business operation into an API failure.
        this.logger.error(`Failed to record ${action} (${request.requestId ?? 'no-request-id'})`, error instanceof Error ? error.stack : undefined);
      }
      return result;
    })())));
  }
}
