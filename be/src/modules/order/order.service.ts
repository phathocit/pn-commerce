import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import {
  Prisma,
  PricingMode,
  InventoryMode,
  ProductStatus,
  type Coupon as CouponRecord,
  type OrderShipment as OrderShipmentRecord,
} from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import {
  BadRequestAppException,
  ConflictAppException,
  NotFoundAppException,
} from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import { getEffectivePrice } from '../product/product-pricing';
import { AvailableCouponsDto, CouponPreviewDto, CreateOrderDto } from './dto/create-order.dto';
import { calculateCouponDiscount, type CouponLine } from '../promotions/coupon-pricing';
import { releaseCouponUsage } from '../promotions/coupon-usage';
import {
  ConfirmShippingDto,
  QuoteShippingConfirmationDto,
  QuoteShippingOptionsDto,
} from './dto/confirm-shipping.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { VnpayService } from '../payment/vnpay.service';
import {
  LogisticsIntegrationService,
  type GhnPreviewItem,
} from '../logistics/logistics-integration.service';
import {
  AhamoveService,
  type AhamoveParcel,
} from '../logistics/ahamove.service';
import { ShippingOptionsDto } from './dto/shipping-options.dto';
import { UpdateManualShippingAddressDto } from './dto/update-manual-shipping-address.dto';
import { UpdateOrderItemShippingDimensionsDto } from './dto/update-order-item-shipping-dimensions.dto';
import { UpdatePcBuildShippingPackagesDto } from './dto/update-pc-build-shipping-packages.dto';
import { OrderConfirmationService } from '../order-confirmation/order-confirmation.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateManualShipmentDto,
  UpdateManualShipmentDto,
} from './dto/manual-shipment.dto';
import { ReconcileShipmentFeeDto } from './dto/shipment-fee-reconciliation.dto';

const orderInclude = {
  items: true,
  payment: true,
  shipment: true,
} satisfies Prisma.OrderInclude;
const MAX_ORDER_SERIALIZATION_RETRIES = 2;
const ORDER_SERIALIZATION_RETRY_BASE_DELAY_MS = 25;

const isOrderSerializationConflict = (error: unknown) => {
  if (!error || typeof error !== 'object') return false;
  const prismaError = error as {
    code?: unknown;
    meta?: {
      driverAdapterError?: {
        cause?: { originalCode?: unknown };
      };
    };
  };
  return (
    prismaError.code === 'P2034' ||
    (prismaError.code === 'P2010' &&
      prismaError.meta?.driverAdapterError?.cause?.originalCode === '40001')
  );
};

type ShippingOption = {
  provider: 'GHN' | 'AHAMOVE' | 'MANUAL';
  serviceId: string | null;
  name: string;
  fee: number;
  expectedDeliveryTime?: string | null;
  environment: string;
};
const shippingItemsInclude = {
  include: {
    variant: {
      select: {
        shippingWeightGrams: true,
        shippingLengthCm: true,
        shippingWidthCm: true,
        shippingHeightCm: true,
      },
    },
  },
} as const;
const packageDimensions = (item: {
  productSnapshot: Prisma.JsonValue;
  variant?: {
    shippingWeightGrams: number | null;
    shippingLengthCm: number | null;
    shippingWidthCm: number | null;
    shippingHeightCm: number | null;
  };
}) => {
  const snapshot =
    item.productSnapshot &&
    typeof item.productSnapshot === 'object' &&
    !Array.isArray(item.productSnapshot)
      ? (item.productSnapshot as Record<string, unknown>)
      : {};
  const keys = [
    'shippingWeightGrams',
    'shippingLengthCm',
    'shippingWidthCm',
    'shippingHeightCm',
  ] as const;
  return keys.map((key) => {
    const saved = Number(snapshot[key]);
    return Number.isInteger(saved) && saved > 0
      ? saved
      : (item.variant?.[key] ?? Number.NaN);
  }) as [number, number, number, number];
};
type PcBuildPackage = {
  pcBuildId: string;
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
};
const pcBuildIdForItem = (item: { productSnapshot: Prisma.JsonValue }) => {
  const snapshot = item.productSnapshot;
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null;
  const pcBuild = snapshot.pcBuild;
  return pcBuild && typeof pcBuild === 'object' && 'id' in pcBuild && typeof pcBuild.id === 'string'
    ? pcBuild.id
    : null;
};
const validatePcBuildPackages = (
  items: Array<{ productSnapshot: Prisma.JsonValue }> = [],
  pcBuildPackages: PcBuildPackage[] = [],
) => {
  const pcBuildIds = new Set(items.map(pcBuildIdForItem).filter((id): id is string => Boolean(id)));
  const packageByBuildId = new Map(pcBuildPackages.map((entry) => [entry.pcBuildId, entry]));
  if (packageByBuildId.size !== pcBuildPackages.length || packageByBuildId.size !== pcBuildIds.size || [...pcBuildIds].some((id) => !packageByBuildId.has(id)))
    throw new BadRequestException('Hãy nhập thông số kiện cho từng bộ PC trong đơn hàng.');
  return pcBuildPackages;
};
const savedPcBuildPackages = (
  value: Prisma.JsonValue | null | undefined,
  shipmentSnapshot?: Prisma.JsonValue | null,
) => {
  if (Array.isArray(value) && value.length) return value as PcBuildPackage[];
  if (shipmentSnapshot && typeof shipmentSnapshot === 'object' && !Array.isArray(shipmentSnapshot)) {
    const legacyPackages = shipmentSnapshot.pcBuildPackages;
    if (Array.isArray(legacyPackages)) return legacyPackages as PcBuildPackage[];
  }
  return Array.isArray(value) ? value as PcBuildPackage[] : [];
};
const buildShippingPackages = (
  items: Array<{ quantity: number; unitPrice: unknown; productSnapshot: Prisma.JsonValue; variant?: { shippingWeightGrams: number | null; shippingLengthCm: number | null; shippingWidthCm: number | null; shippingHeightCm: number | null } }>,
  pcBuildPackages: PcBuildPackage[] = [],
) => {
  const packageByBuildId = new Map(pcBuildPackages.map((entry) => [entry.pcBuildId, entry]));
  const grouped = new Map<string, typeof items>();
  const result: Array<{ name: string; quantity: number; price: number; weight: number; length: number; width: number; height: number }> = [];
  for (const item of items) {
    const pcBuildId = pcBuildIdForItem(item);
    if (pcBuildId) {
      grouped.set(pcBuildId, [...(grouped.get(pcBuildId) ?? []), item]);
      continue;
    }
    const [weight, length, width, height] = packageDimensions(item);
    const snapshot = item.productSnapshot as Record<string, unknown>;
    if ([weight, length, width, height].some((value) => !Number.isInteger(value) || value <= 0))
      throw new BadRequestException(`Sản phẩm ${String(snapshot.productName ?? '')} chưa có đủ thông số đóng gói.`);
    result.push({ name: String(snapshot.productName ?? 'Sản phẩm'), quantity: item.quantity, price: Number(item.unitPrice), weight, length, width, height });
  }
  for (const [pcBuildId, buildItems] of grouped) {
    const packed = packageByBuildId.get(pcBuildId);
    if (!packed)
      throw new BadRequestException(`Hãy nhập kích thước và khối lượng kiện cho bộ PC ${pcBuildId}.`);
    const quantities = new Set(buildItems.map((item) => item.quantity));
    if (quantities.size !== 1)
      throw new BadRequestException('Số lượng linh kiện trong cùng một bộ PC không đồng nhất.');
    const firstSnapshot = buildItems[0].productSnapshot as Record<string, unknown>;
    const pcBuild = firstSnapshot.pcBuild as { name?: unknown } | undefined;
    result.push({
      name: `Bộ PC ${typeof pcBuild?.name === 'string' ? pcBuild.name : ''}`.trim(),
      quantity: buildItems[0].quantity,
      price: buildItems.reduce((sum, item) => sum + Number(item.unitPrice), 0),
      weight: packed.weightGrams,
      length: packed.lengthCm,
      width: packed.widthCm,
      height: packed.heightCm,
    });
  }
  if (packageByBuildId.size !== grouped.size || [...packageByBuildId.keys()].some((id) => !grouped.has(id)))
    throw new BadRequestException('Thông số kiện PC không khớp với cấu hình trong đơn hàng.');
  return result;
};
const isAhamoveAutoCancelledWithoutDriver = (
  status?: string | null,
  reason?: string | null,
) =>
  status === 'CANCELLED' &&
  /auto[_\s-]*cancel.*no[_\s-]*driver[_\s-]*accepted|system_auto_cancel_no_driver_accepted/i.test(
    reason ?? '',
  );
const isSupportedAhamoveService = (name: string) => {
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /sieu toc|\bnhanh\b|\bxe tai\b.*\b320\s?kg\b/.test(normalized);
};

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);
  private shipmentFeeSchemaReady?: Promise<boolean>;
  constructor(
    private readonly prisma: PrismaService,
    private readonly vnpay: VnpayService,
    private readonly logistics: LogisticsIntegrationService,
    private readonly ahamove: AhamoveService,
    private readonly confirmations: OrderConfirmationService,
    private readonly notifications: NotificationsService,
  ) {}

  private async requireApplicableCoupon(
    tx: Prisma.TransactionClient,
    userId: string,
    code: string,
    eligibleSubtotal: number,
    lock = false,
  ) {
    const normalizedCode = code.trim().toUpperCase();
    if (normalizedCode.startsWith('XTECH')) throw new BadRequestAppException(ErrorCode.COUPON_INVALID);
    if (lock) await tx.$queryRaw(Prisma.sql`SELECT id FROM coupons WHERE code = ${normalizedCode} FOR UPDATE`);
    const coupon = await tx.coupon.findUnique({ where: { code: normalizedCode } });
    if (!coupon || coupon.status !== 'ACTIVE') throw new BadRequestAppException(ErrorCode.COUPON_INVALID);
    const now = new Date();
    if (coupon.startAt > now || coupon.endAt <= now) throw new BadRequestAppException(ErrorCode.COUPON_EXPIRED);
    if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) throw new BadRequestAppException(ErrorCode.COUPON_USAGE_LIMIT);
    if (coupon.usageLimitPerUser != null) {
      const userUsage = await tx.couponUsage.count({ where: { couponId: coupon.id, userId, status: 'USED' } });
      if (userUsage >= coupon.usageLimitPerUser) throw new BadRequestAppException(ErrorCode.COUPON_USAGE_LIMIT);
    }
    if (eligibleSubtotal <= 0) throw new BadRequestAppException(ErrorCode.COUPON_INVALID);
    if (coupon.minimumOrderAmount != null && eligibleSubtotal < Number(coupon.minimumOrderAmount)) {
      throw new BadRequestAppException(ErrorCode.COUPON_MIN_ORDER_AMOUNT);
    }
    return coupon;
  }

  async previewCoupon(userId: string, dto: CouponPreviewDto) {
    return this.prisma.$transaction(async (tx) => {
      const lines = this.mergeLines(dto.items);
      const variants = await tx.productVariant.findMany({ where: { id: { in: lines.map((line) => line.variantId) }, deletedAt: null }, include: { product: true, discounts: true } });
      const byId = new Map(variants.map((variant) => [variant.id, variant]));
      if (byId.size !== lines.length) throw new BadRequestAppException(ErrorCode.PRODUCT_NOT_FOUND);
      const pricedLines: CouponLine[] = lines.map((line) => {
        const variant = byId.get(line.variantId)!;
        if (variant.status !== 'ACTIVE' || variant.product.status !== ProductStatus.PUBLISHED || variant.product.deletedAt || variant.pricingMode === PricingMode.CONTACT || variant.price == null) {
          throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'items', message: `${variant.product.name} hiện không thể đặt hàng.` }]);
        }
        const price = getEffectivePrice(variant)!;
        if (this.toCents(price) !== this.toCents(line.expectedUnitPrice)) throw new ConflictAppException(ErrorCode.ORDER_PRICE_CHANGED);
        return { subtotal: this.fromCents(this.toCents(price * line.quantity)), vatRate: variant.product.vatRate ?? 10, discounted: price < Number(variant.price) };
      });
      const normalizedCode = dto.code.trim().toUpperCase();
      const candidate = await tx.coupon.findUnique({ where: { code: normalizedCode } });
      if (!candidate) throw new BadRequestAppException(ErrorCode.COUPON_NOT_FOUND);
      const preliminary = calculateCouponDiscount(candidate, pricedLines, candidate.allowOnDiscountedProducts);
      const coupon = await this.requireApplicableCoupon(tx, userId, dto.code, preliminary.eligibleSubtotal);
      const result = calculateCouponDiscount(coupon, pricedLines, coupon.allowOnDiscountedProducts);
      return { code: coupon.code, name: coupon.name, eligibleSubtotal: result.eligibleSubtotal, discountAmount: result.discountAmount, vatAmount: result.vatAmount };
    });
  }

  async listAvailableCoupons(userId: string, dto: AvailableCouponsDto) {
    return this.prisma.$transaction(async (tx) => {
      const lines = this.mergeLines(dto.items);
      const variants = await tx.productVariant.findMany({ where: { id: { in: lines.map((line) => line.variantId) }, deletedAt: null }, include: { product: true, discounts: true } });
      const byId = new Map(variants.map((variant) => [variant.id, variant]));
      if (byId.size !== lines.length) throw new BadRequestAppException(ErrorCode.PRODUCT_NOT_FOUND);
      const pricedLines: CouponLine[] = lines.map((line) => {
        const variant = byId.get(line.variantId)!;
        if (variant.status !== 'ACTIVE' || variant.product.status !== ProductStatus.PUBLISHED || variant.product.deletedAt || variant.pricingMode === PricingMode.CONTACT || variant.price == null) {
          throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [{ field: 'items', message: `${variant.product.name} hiện không thể đặt hàng.` }]);
        }
        const price = getEffectivePrice(variant)!;
        if (this.toCents(price) !== this.toCents(line.expectedUnitPrice)) throw new ConflictAppException(ErrorCode.ORDER_PRICE_CHANGED);
        return { subtotal: this.fromCents(this.toCents(price * line.quantity)), vatRate: variant.product.vatRate ?? 10, discounted: price < Number(variant.price) };
      });
      const now = new Date();
      const coupons = await tx.coupon.findMany({ where: { NOT: { code: { startsWith: 'XTECH', mode: 'insensitive' } }, status: 'ACTIVE', startAt: { lte: now }, endAt: { gt: now } }, orderBy: { endAt: 'asc' } });
      if (!coupons.length) return [];
      const usageCounts = await tx.couponUsage.groupBy({ by: ['couponId'], where: { couponId: { in: coupons.map((coupon) => coupon.id) }, userId, status: 'USED' }, _count: { _all: true } });
      const userUsage = new Map(usageCounts.map((usage) => [usage.couponId, usage._count._all]));
      return coupons.flatMap((coupon) => {
        if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return [];
        const usedByUser = userUsage.get(coupon.id) ?? 0;
        if (coupon.usageLimitPerUser != null && usedByUser >= coupon.usageLimitPerUser) return [];
        const result = calculateCouponDiscount(coupon, pricedLines, coupon.allowOnDiscountedProducts);
        const minimumOrderAmount = coupon.minimumOrderAmount == null ? null : Number(coupon.minimumOrderAmount);
        const amountNeeded = minimumOrderAmount == null ? 0 : Math.max(0, minimumOrderAmount - result.eligibleSubtotal);
        const reason = result.eligibleSubtotal <= 0
          ? 'Voucher không áp dụng cho sản phẩm hiện tại.'
          : amountNeeded > 0
            ? `Mua thêm ${amountNeeded.toLocaleString('vi-VN')}₫ sản phẩm đủ điều kiện để áp dụng.`
            : null;
        return [{
          code: coupon.code,
          name: coupon.name,
          description: coupon.description,
          discountType: coupon.discountType,
          discountValue: Number(coupon.discountValue),
          maximumDiscountAmount: coupon.maximumDiscountAmount == null ? null : Number(coupon.maximumDiscountAmount),
          minimumOrderAmount,
          eligibleSubtotal: result.eligibleSubtotal,
          amountNeeded,
          discountAmount: result.discountAmount,
          remainingUses: coupon.usageLimit == null ? null : Math.max(0, coupon.usageLimit - coupon.usedCount),
          remainingUsesPerUser: coupon.usageLimitPerUser == null ? null : Math.max(0, coupon.usageLimitPerUser - usedByUser),
          allowOnDiscountedProducts: coupon.allowOnDiscountedProducts,
          startAt: coupon.startAt,
          endAt: coupon.endAt,
          applicable: !reason,
          reason,
        }];
      });
    });
  }

  private shipmentFeeColumnsExist() {
    return (this.shipmentFeeSchemaReady ??= Promise.resolve(
      this.prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS count FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name IN ('order_shipments', 'order_shipment_attempts')
          AND column_name IN ('quoted_shipping_fee', 'reconciled_shipping_fee', 'fee_reconciled_at', 'fee_reconciled_by_id', 'fee_reconciliation_note')
      `),
    )
      .then((rows) => rows?.[0]?.count === 10)
      .catch(() => false));
  }

  private async writeShipmentFeeFields(
    tx: Prisma.TransactionClient,
    table: 'order_shipments' | 'order_shipment_attempts',
    id: string,
    fields: { quotedFee: number | null; finalFee?: number | null; reconciledAt?: Date | null; reconciledById?: string | null; note?: string | null },
  ) {
    if (!(await this.shipmentFeeColumnsExist())) return;
    if (table === 'order_shipments') {
      await tx.$executeRaw(Prisma.sql`UPDATE order_shipments SET quoted_shipping_fee = ${fields.quotedFee},
        reconciled_shipping_fee = ${fields.finalFee ?? null}, fee_reconciled_at = ${fields.reconciledAt ?? null},
        fee_reconciled_by_id = ${fields.reconciledById ?? null}, fee_reconciliation_note = ${fields.note ?? null} WHERE id = ${id}`);
    } else {
      await tx.$executeRaw(Prisma.sql`UPDATE order_shipment_attempts SET quoted_shipping_fee = ${fields.quotedFee},
        reconciled_shipping_fee = ${fields.finalFee ?? null}, fee_reconciled_at = ${fields.reconciledAt ?? null},
        fee_reconciled_by_id = ${fields.reconciledById ?? null}, fee_reconciliation_note = ${fields.note ?? null} WHERE id = ${id}`);
    }
  }

  private async readShipmentFeeFields(
    tx: Prisma.TransactionClient,
    table: 'order_shipments' | 'order_shipment_attempts',
    id: string,
  ) {
    if (!(await this.shipmentFeeColumnsExist())) return null;
    const query = table === 'order_shipments'
      ? Prisma.sql`SELECT provider, quoted_shipping_fee AS "quotedFee", shipping_fee AS "reportedFee",
          manual_shipping_fee AS "manualFee", reconciled_shipping_fee AS "finalFee", fee_reconciled_at AS "reconciledAt",
          fee_reconciled_by_id AS "reconciledById", fee_reconciliation_note AS note FROM order_shipments WHERE id = ${id}`
      : Prisma.sql`SELECT provider, quoted_shipping_fee AS "quotedFee", shipping_fee AS "reportedFee",
          manual_shipping_fee AS "manualFee", reconciled_shipping_fee AS "finalFee", fee_reconciled_at AS "reconciledAt",
          fee_reconciled_by_id AS "reconciledById", fee_reconciliation_note AS note FROM order_shipment_attempts WHERE id = ${id}`;
    const rows = await tx.$queryRaw<Array<{ provider: string; quotedFee: number | null; reportedFee: number | null; manualFee: number | null; finalFee: number | null; reconciledAt: Date | null; reconciledById: string | null; note: string | null }>>(query);
    return rows[0] ?? null;
  }

  async shippingOptions(_userId: string | undefined, dto: ShippingOptionsDto) {
    const address = await this.logistics.resolveCheckoutAddress(
      dto.shippingProvinceCode,
      dto.shippingWardCode,
      dto.shippingAddressFormat,
      dto.shippingDistrictCode,
    );
    const lines = this.mergeLines(dto.items);
    const variants = await this.prisma.productVariant.findMany({
      where: {
        id: { in: lines.map((line) => line.variantId) },
        deletedAt: null,
      },
      include: { product: true, discounts: true },
    });
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    if (byId.size !== lines.length)
      throw new BadRequestAppException(ErrorCode.PRODUCT_NOT_FOUND);

    let subtotal = 0;
    let vatAmount = 0;
    const missingPackages: string[] = [];
    const ghnItems: GhnPreviewItem[] = [];
    const ahaItems: AhamoveParcel[] = [];
    for (const line of lines) {
      const variant = byId.get(line.variantId)!;
      if (
        variant.status !== 'ACTIVE' ||
        variant.product.status !== ProductStatus.PUBLISHED ||
        variant.product.deletedAt
      )
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'items',
            message: `${variant.product.name} hiện không thể đặt hàng.`,
          },
        ]);
      if (variant.pricingMode === PricingMode.CONTACT || variant.price == null)
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'items',
            message: `${variant.product.name} không có giá đặt hàng trực tuyến.`,
          },
        ]);
      const price = getEffectivePrice(variant)!;
      if (this.toCents(price) !== this.toCents(line.expectedUnitPrice))
        throw new ConflictAppException(ErrorCode.ORDER_PRICE_CHANGED);
      const lineSubtotal = price * line.quantity;
      subtotal += lineSubtotal;
      vatAmount += this.calculateVatAmount(
        lineSubtotal,
        variant.product.vatRate ?? 10,
      );
      const dimensions = [
        variant.shippingWeightGrams,
        variant.shippingLengthCm,
        variant.shippingWidthCm,
        variant.shippingHeightCm,
      ];
      if (dimensions.some((value) => !Number.isInteger(value) || value! <= 0)) {
        missingPackages.push(variant.product.name);
        continue;
      }
      const [weight, length, width, height] = dimensions as [
        number,
        number,
        number,
        number,
      ];
      ghnItems.push({
        name: variant.product.name,
        quantity: line.quantity,
        price,
        weight,
        length,
        width,
        height,
      });
      ahaItems.push({
        name: variant.product.name,
        quantity: line.quantity,
        price,
        weightGrams: weight,
        lengthCm: length,
        widthCm: width,
        heightCm: height,
      });
    }
    if (missingPackages.length)
      return {
        options: [],
        unavailable: [
          `Cần nhập khối lượng và kích thước đóng gói cho: ${[...new Set(missingPackages)].join(', ')}.`,
        ],
      };
    subtotal = this.fromCents(this.toCents(subtotal));
    vatAmount = this.fromCents(this.toCents(vatAmount));
    const options: ShippingOption[] = [];
    const unavailable: string[] = [];
    const logisticSettings = await this.logistics.adminSettings();
    if (logisticSettings.ghn.readyForRates) {
      try {
        const quote = await this.logistics.previewGhn({
          addressFormat: address.addressFormat,
          provinceName: address.provinceName,
          districtName: address.districtName,
          wardName: address.wardName,
          address: dto.shippingAddressDetail,
          receiverName: dto.receiverName,
          receiverPhone: dto.receiverPhone,
          paymentMethod: dto.paymentMethod,
          items: ghnItems,
          subtotal,
        });
        const finalQuote =
          dto.paymentMethod === 'COD'
            ? await this.logistics.previewGhn({
                addressFormat: address.addressFormat,
                provinceName: address.provinceName,
                districtName: address.districtName,
                wardName: address.wardName,
                address: dto.shippingAddressDetail,
                receiverName: dto.receiverName,
                receiverPhone: dto.receiverPhone,
                paymentMethod: dto.paymentMethod,
                items: ghnItems,
                subtotal,
                codAmount: subtotal + vatAmount + quote.shippingFee,
              })
            : quote;
        options.push({
          provider: 'GHN',
          serviceId: null,
          name: 'Giao Hàng Nhanh',
          fee: finalQuote.shippingFee,
          expectedDeliveryTime: finalQuote.expectedDeliveryTime,
          environment: logisticSettings.ghn.environment,
        });
      } catch (error) {
        unavailable.push(
          error instanceof Error
            ? `GHN: ${error.message}`
            : 'GHN hiện chưa báo được phí.',
        );
      }
    }

    const ahaSettings = await this.ahamove.adminSettings();
    if (
      ahaSettings.readyForBooking &&
      dto.destinationLatitude != null &&
      dto.destinationLongitude != null
    ) {
      try {
        const services = await this.ahamove.services();
        const destination = {
          address: [
            dto.shippingAddressDetail,
            address.wardName,
            address.districtName,
            address.provinceName,
          ]
            .filter(Boolean)
            .join(', '),
          name: dto.receiverName,
          mobile: this.normalizeAhamovePhone(dto.receiverPhone),
          lat: dto.destinationLatitude,
          lng: dto.destinationLongitude,
        };
        const estimates = await Promise.all(
          services
            .filter((service) => isSupportedAhamoveService(service.name))
            .slice(0, 6)
            .map(async (service) => {
              try {
                const quote = await this.ahamove.estimate({
                  destination,
                  parcels: ahaItems,
                  orderCode: 'CHECKOUT-QUOTE',
                  codAmount:
                    dto.paymentMethod === 'COD' ? subtotal + vatAmount : 0,
                  serviceId: service.id,
                  paymentMethod: 'BALANCE',
                });
                const finalQuote =
                  dto.paymentMethod === 'COD'
                    ? await this.ahamove.estimate({
                        destination,
                        parcels: ahaItems,
                        orderCode: 'CHECKOUT-QUOTE',
                        codAmount: subtotal + vatAmount + quote.fee,
                        serviceId: service.id,
                        paymentMethod: 'BALANCE',
                      })
                    : quote;
                return {
                  provider: 'AHAMOVE' as const,
                  serviceId: service.id,
                  name: service.name,
                  fee: finalQuote.fee,
                  environment: ahaSettings.environment,
                };
              } catch {
                return null;
              }
            }),
        );
        options.push(
          ...estimates.filter(
            (quote): quote is NonNullable<typeof quote> => quote !== null,
          ),
        );
        if (!estimates.some(Boolean))
          unavailable.push(
            'Ahamove: chưa có dịch vụ phù hợp với địa chỉ và kiện hàng này.',
          );
      } catch (error) {
        unavailable.push(
          error instanceof Error
            ? `Ahamove: ${error.message}`
            : 'Ahamove hiện chưa báo được phí.',
        );
      }
    } else if (ahaSettings.readyForBooking) {
      unavailable.push(
        'Ahamove cần tọa độ giao hàng; Admin sẽ chuẩn hóa địa chỉ nếu chọn hãng này.',
      );
    }

    if (!logisticSettings.ghn.readyForRates)
      unavailable.push('GHN chưa đủ cấu hình để báo phí.');
    if (!ahaSettings.readyForBooking)
      unavailable.push('Ahamove chưa đủ cấu hình điểm lấy hàng.');
    if (
      !options.length &&
      (logisticSettings.ghn.readyForRates || ahaSettings.readyForBooking)
    ) {
      const fallback = (logisticSettings.shippingFallbackFees ?? []).find(
        (item) =>
          item.addressFormat === address.addressFormat &&
          item.provinceCode === address.provinceCode,
      );
      if (fallback)
        options.push({
          provider: 'MANUAL',
          serviceId: `FALLBACK:${address.addressFormat}:${address.provinceCode}`,
          name: `Giao hàng theo phí dự phòng · ${fallback.provinceName}`,
          fee: fallback.fee,
          environment: 'MANUAL',
        });
      if (options.some((option) => option.provider === 'MANUAL'))
        unavailable.length = 0;
    }
    return { options, unavailable };
  }

  private async fallbackShippingOption(
    addressFormat: 'CURRENT' | 'LEGACY',
    provinceCode: string,
  ) {
    const fallback = await this.logistics.checkoutShippingFallbackFee(
      addressFormat,
      provinceCode,
    );
    return fallback
      ? {
          provider: 'MANUAL' as const,
          serviceId: `FALLBACK:${fallback.addressFormat}:${fallback.provinceCode}`,
          name: `Phí giao hàng · ${fallback.provinceName}`,
          fee: fallback.fee,
          environment: 'MANUAL',
        }
      : null;
  }

  private normalizeAhamovePhone(value: string) {
    const phone = value.replace(/[\s().-]/g, '');
    return phone.startsWith('0')
      ? `84${phone.slice(1)}`
      : phone.startsWith('+')
        ? phone.slice(1)
        : phone;
  }

  async createShipment(orderId: string, actorId?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: shippingItemsInclude, payment: true, shipment: true },
    });
    if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    if (!order.shippingProvider || !order.shipment)
      throw new BadRequestException(
        'Đơn này chưa chọn đơn vị vận chuyển tích hợp.',
      );
    if (order.shippingProvider === 'MANUAL')
      throw new BadRequestException(
        'Đơn đang chờ Admin chọn GHN hoặc Ahamove trước khi tạo vận đơn.',
      );
    if (order.status !== 'CONFIRMED' && order.status !== 'SHIPPING')
      throw new ConflictException('Chỉ tạo vận đơn cho đơn đã xác nhận.');
    if (order.shipment.externalId) return order;
    const addressSnapshot =
      order.shipment.adminAddressSnapshot &&
      typeof order.shipment.adminAddressSnapshot === 'object' &&
      !Array.isArray(order.shipment.adminAddressSnapshot)
        ? (order.shipment.adminAddressSnapshot as Record<string, unknown>)
        : null;
    const destination = {
      receiverName:
        typeof addressSnapshot?.receiverName === 'string'
          ? addressSnapshot.receiverName
          : order.receiverName,
      receiverPhone:
        typeof addressSnapshot?.receiverPhone === 'string'
          ? addressSnapshot.receiverPhone
          : order.receiverPhone,
      addressFormat:
        typeof addressSnapshot?.addressFormat === 'string'
          ? (addressSnapshot.addressFormat as 'CURRENT' | 'LEGACY')
          : (order.shippingAddressFormat as 'CURRENT' | 'LEGACY'),
      provinceName:
        typeof addressSnapshot?.provinceName === 'string'
          ? addressSnapshot.provinceName
          : order.shippingProvince,
      districtName:
        typeof addressSnapshot?.districtName === 'string'
          ? addressSnapshot.districtName
          : order.shippingDistrict,
      wardName:
        typeof addressSnapshot?.wardName === 'string'
          ? addressSnapshot.wardName
          : order.shippingWard,
      addressDetail:
        typeof addressSnapshot?.addressDetail === 'string'
          ? addressSnapshot.addressDetail
          : order.shippingAddressDetail,
      fullAddress:
        typeof addressSnapshot?.fullAddress === 'string'
          ? addressSnapshot.fullAddress
          : order.shippingAddress,
      latitude:
        typeof addressSnapshot?.latitude === 'number'
          ? addressSnapshot.latitude
          : order.shippingLatitude,
      longitude:
        typeof addressSnapshot?.longitude === 'number'
          ? addressSnapshot.longitude
          : order.shippingLongitude,
    };
    const pcBuildPackages = savedPcBuildPackages(
      order.pcBuildShippingPackages,
      order.shipment?.adminAddressSnapshot,
    );

    // An order-on-request item is not physically available until Admin converts it
    // to tracked inventory and receives stock. Reserve all items before contacting
    // a carrier so an empty/untracked item can never be dispatched accidentally.
    await this.reserveOrderForShipment(orderId, actorId);

    const claimedShipment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
      );
      const current = await tx.orderShipment.findUnique({
        where: { id: order.shipment!.id },
      });
      if (
        !current ||
        !['NOT_CREATED', 'ERROR'].includes(current.status) ||
        current.externalId
      )
        return null;
      if (current.status === 'ERROR') {
        await this.archiveShipmentAttempt(tx, current);
        await tx.orderShipment.update({
          where: { id: current.id },
          data: {
            attemptNumber: { increment: 1 },
            status: 'CREATING',
            lastError: null,
            externalId: null,
            shippingFee: null,
            subStatus: null,
            deliveryStatus: null,
            deliveryFailureComment: null,
            deliveryFailedAt: null,
            cancelByUser: null,
            cancelComment: null,
            lastSyncedAt: null,
          },
        });
        await this.writeShipmentFeeFields(tx, 'order_shipments', current.id, { quotedFee: null });
      } else {
        const claim = await tx.orderShipment.updateMany({
          where: { id: current.id, status: 'NOT_CREATED', externalId: null },
          data: { status: 'CREATING', lastError: null },
        });
        if (claim.count !== 1) return null;
      }
      return tx.orderShipment.findUnique({ where: { id: current.id } });
    });
    if (!claimedShipment) {
      const latest = await this.prisma.order.findUnique({
        where: { id: orderId },
        include: { items: true, payment: true, shipment: true },
      });
      if (latest?.shipment?.externalId) return latest;
      throw new ConflictException(
        'Vận đơn đang được tạo ở một phiên khác. Hãy tải lại sau ít phút.',
      );
    }

    try {
      let shipment: {
        externalId: string;
        status: string;
        trackingUrl: string | null;
        fee: number | null;
      };
      if (order.shippingProvider === 'GHN') {
        const packages = buildShippingPackages(order.items, pcBuildPackages);
        const result = await this.logistics.createGhnShipment({
          addressFormat: destination.addressFormat,
          provinceName: destination.provinceName,
          districtName: destination.districtName,
          wardName: destination.wardName,
          address: destination.addressDetail,
          receiverName: destination.receiverName,
          receiverPhone: destination.receiverPhone,
          paymentMethod: order.payment?.method === 'VNPAY' ? 'VNPAY' : 'COD',
          items: packages,
          subtotal: Number(order.subtotal),
          clientOrderCode: order.orderCode,
          codAmount:
            order.payment?.method === 'COD' ? Number(order.totalAmount) : 0,
        });
        shipment = {
          externalId: result.orderCode,
          status: 'CREATED',
          trackingUrl: null,
          fee: result.totalFee,
        };
      } else if (order.shippingProvider === 'AHAMOVE') {
        if (destination.latitude == null || destination.longitude == null)
          throw new BadRequestException(
            'Đơn hàng thiếu tọa độ địa chỉ để tạo vận đơn Ahamove.',
          );
        const carrierDestination = {
          address: destination.fullAddress,
          name: destination.receiverName,
          mobile: this.normalizeAhamovePhone(destination.receiverPhone),
          lat: destination.latitude,
          lng: destination.longitude,
        };
        const parcels = buildShippingPackages(order.items, pcBuildPackages).map((item) => ({
          name: item.name,
          quantity: item.quantity,
          price: item.price,
          weightGrams: item.weight,
          lengthCm: item.length,
          widthCm: item.width,
          heightCm: item.height,
        }));
        const environment =
          order.shippingEnvironment === 'PRODUCTION' ? 'PRODUCTION' : 'STAGING';
        const found = await this.ahamove.findByTracking(
          order.orderCode,
          order.createdAt,
        );
        const existing = found[0];
        const result = existing
          ? {
              orderId: existing._id,
              status: existing.status,
              trackingUrl: (
                await this.ahamove.trackingUrl(existing._id, environment)
              ).url,
              fee: null,
            }
          : await this.ahamove.create({
              destination: carrierDestination,
              parcels,
              orderCode: order.orderCode,
              codAmount:
                order.payment?.method === 'COD' ? Number(order.totalAmount) : 0,
              serviceId: order.shippingServiceId ?? '',
              paymentMethod: 'BALANCE',
            });
        shipment = {
          externalId: result.orderId,
          status: result.status,
          trackingUrl: result.trackingUrl,
          fee: result.fee,
        };
      } else {
        throw new BadRequestException(
          'Đơn vị vận chuyển của đơn hàng không hợp lệ.',
        );
      }
      await this.prisma.orderShipment.update({
        where: { id: order.shipment.id },
        data: {
          status: shipment.status,
          externalId: shipment.externalId,
          trackingUrl: shipment.trackingUrl,
          shippingFee: shipment.fee ?? undefined,
          lastSyncedAt: new Date(),
          lastError: null,
        },
      });
      await this.prisma.orderEvent.create({
        data: {
          orderId,
          type: 'SHIPMENT_CREATED',
          source: actorId ? 'ADMIN' : 'SYSTEM',
          actorId: actorId ?? null,
          message: `${order.shippingProvider} tạo vận đơn ${shipment.externalId} với trạng thái ${shipment.status}.`,
          metadata: {
            provider: order.shippingProvider,
            externalId: shipment.externalId,
            status: shipment.status,
          },
        },
      });
      return this.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true, payment: true, shipment: true },
      });
    } catch (error) {
      await this.prisma.orderShipment.update({
        where: { id: order.shipment.id },
        data: {
          status: 'ERROR',
          lastError: (error instanceof Error
            ? error.message
            : 'Không tạo được vận đơn.'
          ).slice(0, 500),
        },
      });
      throw error;
    }
  }

  private async reserveOrderForShipment(orderId: string, actorId?: string) {
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
        );
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: {
            items: {
              include: {
                variant: {
                  select: {
                    inventoryMode: true,
                    product: { select: { name: true } },
                  },
                },
                inventoryReservations: true,
              },
            },
          },
        });
        if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
        if (order.status !== 'CONFIRMED' && order.status !== 'SHIPPING')
          throw new ConflictException(
            'Chỉ có thể chuẩn bị hàng cho đơn đã xác nhận.',
          );
        for (const item of order.items) {
          const active = item.inventoryReservations.filter(
            (r) => !r.releasedAt && !r.consumedAt,
          );
          let remaining = Math.max(
            0,
            item.quantity - active.reduce((sum, r) => sum + r.quantity, 0),
          );
          if (!remaining) continue;
          if (item.variant.inventoryMode !== InventoryMode.TRACKED) {
            throw new ConflictException(
              `“${item.variant.product.name}” chưa được chuẩn bị đủ và giữ cho đơn này. Hãy chuẩn bị hàng trong chi tiết đơn trước khi tạo vận đơn.`,
            );
          }
          const inventories = await tx.$queryRaw<
            Array<{
              warehouse_id: string;
              quantity: number;
              reserved_quantity: number;
            }>
          >(Prisma.sql`
          SELECT warehouse_id, quantity, reserved_quantity FROM inventories
          WHERE variant_id = ${item.variantId} ORDER BY created_at, warehouse_id FOR UPDATE
        `);
          for (const inventory of inventories) {
            const quantity = Math.min(
              remaining,
              Math.max(0, inventory.quantity - inventory.reserved_quantity),
            );
            if (!quantity) continue;
            await tx.inventory.update({
              where: {
                variantId_warehouseId: {
                  variantId: item.variantId,
                  warehouseId: inventory.warehouse_id,
                },
              },
              data: { reservedQuantity: { increment: quantity } },
            });
            await tx.stockMovement.create({
              data: {
                type: 'RESERVE',
                quantity,
                referenceType: 'ORDER',
                referenceId: order.id,
                note: `Giữ hàng chuẩn bị giao đơn ${order.orderCode}`,
                variantId: item.variantId,
                warehouseId: inventory.warehouse_id,
                createdById: actorId ?? null,
                quantityBefore: inventory.quantity,
                quantityAfter: inventory.quantity,
                reservedBefore: inventory.reserved_quantity,
                reservedAfter: inventory.reserved_quantity + quantity,
              },
            });
            await tx.orderInventoryReservation.create({
              data: {
                orderItemId: item.id,
                variantId: item.variantId,
                warehouseId: inventory.warehouse_id,
                quantity,
              },
            });
            remaining -= quantity;
            if (!remaining) break;
          }
          if (remaining)
            throw new ConflictException(
              `Tồn kho khả dụng không đủ để chuẩn bị giao đơn ${order.orderCode}.`,
            );
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private async archiveShipmentAttempt(
    tx: Prisma.TransactionClient,
    shipment: OrderShipmentRecord,
  ) {
    const fees = await this.readShipmentFeeFields(tx, 'order_shipments', shipment.id);
    const archived = await tx.orderShipmentAttempt.create({
      data: {
        orderId: shipment.orderId,
        attemptNumber: shipment.attemptNumber,
        provider: shipment.provider,
        serviceId: shipment.serviceId,
        environment: shipment.environment,
        status: shipment.status,
        subStatus: shipment.subStatus,
        deliveryStatus: shipment.deliveryStatus,
        deliveryFailureComment: shipment.deliveryFailureComment,
        deliveryFailedAt: shipment.deliveryFailedAt,
        cancelByUser: shipment.cancelByUser,
        cancelComment: shipment.cancelComment,
        externalId: shipment.externalId,
        trackingUrl: shipment.trackingUrl,
        shippingFee: shipment.shippingFee,
        providerName: shipment.providerName,
        manualNote: shipment.manualNote,
        manualStatus: shipment.manualStatus,
        manualTrackingCode: shipment.manualTrackingCode,
        manualTrackingUrl: shipment.manualTrackingUrl,
        manualShippingFee: shipment.manualShippingFee,
        adminAddressSnapshot: shipment.adminAddressSnapshot ?? Prisma.DbNull,
        lastSyncedAt: shipment.lastSyncedAt,
        lastError: shipment.lastError,
        attemptCreatedAt: shipment.createdAt,
      },
    });
    await this.writeShipmentFeeFields(tx, 'order_shipment_attempts', archived.id, {
      quotedFee: fees?.quotedFee == null ? null : Number(fees.quotedFee),
      finalFee: fees?.finalFee == null ? null : Number(fees.finalFee),
      reconciledAt: fees?.reconciledAt ?? null,
      reconciledById: fees?.reconciledById ?? null,
      note: fees?.note ?? null,
    });
  }

  async receiveOrderOnRequestStock(
    orderId: string,
    adminId: string,
    itemId: string,
    quantity: number,
  ) {
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 100000) {
      throw new BadRequestException('Số lượng nhận phải là số nguyên dương.');
    }
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
        );
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: {
            shipment: true,
            items: {
              include: {
                variant: {
                  select: {
                    inventoryMode: true,
                    sku: true,
                    product: { select: { name: true } },
                  },
                },
                inventoryReservations: true,
              },
            },
          },
        });
        if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
        if (order.status !== 'CONFIRMED' || order.shipment?.externalId) {
          throw new ConflictException(
            'Chỉ nhận hàng cho đơn đã xác nhận và chưa tạo vận đơn.',
          );
        }
        const item = order.items.find((candidate) => candidate.id === itemId);
        if (!item) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
        if (item.variant.inventoryMode !== InventoryMode.ORDER_ON_REQUEST) {
          throw new ConflictException(
            'Mặt hàng này đang theo dõi tồn kho thông thường, không cần nhận hàng riêng cho đơn.',
          );
        }
        const activeReservations = item.inventoryReservations.filter(
          (reservation) => !reservation.releasedAt && !reservation.consumedAt,
        );
        const alreadyReserved = activeReservations.reduce(
          (sum, reservation) => sum + reservation.quantity,
          0,
        );
        const remainingForOrder = item.quantity - alreadyReserved;
        if (quantity > remainingForOrder) {
          throw new BadRequestException(
            `Chỉ còn cần nhận ${Math.max(0, remainingForOrder)} sản phẩm cho đơn này.`,
          );
        }

        const inventoryRows = await tx.$queryRaw<
          Array<{ warehouse_id: string; quantity: number; reserved_quantity: number }>
        >(Prisma.sql`
          SELECT warehouse_id, quantity, reserved_quantity FROM inventories
          WHERE variant_id = ${item.variantId}
          ORDER BY created_at, warehouse_id FOR UPDATE
        `);
        const reserveForItem = async (warehouseId: string, reservedQuantity: number) => {
          const reservation = await tx.orderInventoryReservation.findUnique({
            where: { orderItemId_warehouseId: { orderItemId: item.id, warehouseId } },
          });
          if (reservation && (reservation.releasedAt || reservation.consumedAt)) {
            throw new ConflictException(
              'Lượt giữ hàng trước của mặt hàng này đã kết thúc; cần Admin kiểm tra lịch sử trước khi nhận thêm.',
            );
          }
          if (reservation) {
            await tx.orderInventoryReservation.update({
              where: { id: reservation.id },
              data: { quantity: { increment: reservedQuantity } },
            });
          } else {
            await tx.orderInventoryReservation.create({
              data: { orderItemId: item.id, variantId: item.variantId, warehouseId, quantity: reservedQuantity },
            });
          }
        };

        let remainingToReserve = quantity;
        let reusedQuantity = 0;
        for (const inventory of inventoryRows) {
          const available = Math.max(0, inventory.quantity - inventory.reserved_quantity);
          const reserveQuantity = Math.min(remainingToReserve, available);
          if (!reserveQuantity) continue;
          await tx.inventory.update({
            where: { variantId_warehouseId: { variantId: item.variantId, warehouseId: inventory.warehouse_id } },
            data: { reservedQuantity: { increment: reserveQuantity } },
          });
          await reserveForItem(inventory.warehouse_id, reserveQuantity);
          await tx.stockMovement.create({
            data: {
              type: 'RESERVE', quantity: reserveQuantity, referenceType: 'ORDER', referenceId: order.id,
              note: `Giữ ${reserveQuantity} sản phẩm có sẵn cho đơn ${order.orderCode}`,
              variantId: item.variantId, warehouseId: inventory.warehouse_id, createdById: adminId,
              quantityBefore: inventory.quantity, quantityAfter: inventory.quantity,
              reservedBefore: inventory.reserved_quantity, reservedAfter: inventory.reserved_quantity + reserveQuantity,
            },
          });
          remainingToReserve -= reserveQuantity;
          reusedQuantity += reserveQuantity;
          if (!remainingToReserve) break;
        }

        const importedQuantity = remainingToReserve;
        if (importedQuantity > 0) {
          let warehouseId = activeReservations[0]?.warehouseId ?? inventoryRows[0]?.warehouse_id;
          if (!warehouseId) {
            let warehouse = await tx.warehouse.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } });
            if (!warehouse) warehouse = await tx.warehouse.create({ data: { name: 'Kho mặc định' }, select: { id: true } });
            warehouseId = warehouse.id;
          }
          await tx.inventory.upsert({
            where: { variantId_warehouseId: { variantId: item.variantId, warehouseId } },
            create: { variantId: item.variantId, warehouseId, quantity: 0, reservedQuantity: 0 },
            update: {},
          });
          const [before] = await tx.$queryRaw<Array<{ quantity: number; reserved_quantity: number }>>(Prisma.sql`
            SELECT quantity, reserved_quantity FROM inventories
            WHERE variant_id = ${item.variantId} AND warehouse_id = ${warehouseId} FOR UPDATE
          `);
          if (!before) throw new ConflictAppException(ErrorCode.DB_CONFLICT);
          await tx.inventory.update({
            where: { variantId_warehouseId: { variantId: item.variantId, warehouseId } },
            data: { quantity: { increment: importedQuantity }, reservedQuantity: { increment: importedQuantity } },
          });
          await reserveForItem(warehouseId, importedQuantity);
          await tx.stockMovement.create({
            data: {
              type: 'IMPORT', quantity: importedQuantity, referenceType: 'ORDER', referenceId: order.id,
              note: `Nhập và giữ ${importedQuantity} sản phẩm cho đơn ${order.orderCode}`,
              variantId: item.variantId, warehouseId, createdById: adminId,
              quantityBefore: before.quantity, quantityAfter: before.quantity + importedQuantity,
              reservedBefore: before.reserved_quantity, reservedAfter: before.reserved_quantity + importedQuantity,
            },
          });
        }

        const snapshot =
          item.productSnapshot &&
          typeof item.productSnapshot === 'object' &&
          !Array.isArray(item.productSnapshot)
            ? (item.productSnapshot as Record<string, unknown>)
            : {};
        const productName =
          typeof snapshot.productName === 'string'
            ? snapshot.productName
            : item.variant.product.name;
        const inventoryQuantityBefore = inventoryRows.reduce((sum, inventory) => sum + inventory.quantity, 0);
        const inventoryReservedBefore = inventoryRows.reduce((sum, inventory) => sum + inventory.reserved_quantity, 0);
        const stockAction = [
          reusedQuantity ? `dùng ${reusedQuantity} sản phẩm có sẵn` : null,
          importedQuantity ? `nhập thêm ${importedQuantity} sản phẩm` : null,
        ].filter(Boolean).join(', ');
        await tx.orderEvent.create({
          data: {
            orderId: order.id,
            type: 'ORDER_STOCK_RECEIVED',
            source: 'ADMIN',
            actorId: adminId,
            message: `Admin ${stockAction} ${productName} và giữ riêng cho đơn ${order.orderCode}.`,
            metadata: {
              itemId: item.id,
              productName,
              sku: item.variant.sku,
              quantity,
              reusedQuantity,
              importedQuantity,
              reservedForOrder: alreadyReserved + quantity,
              orderedQuantity: item.quantity,
            },
          },
        });
        await tx.auditLog.create({
          data: {
            userId: adminId,
            action: 'ORDER_STOCK_RECEIVED',
            resourceType: 'ORDER',
            resourceId: order.id,
            before: {
              orderCode: order.orderCode,
              product: productName,
              sku: item.variant.sku,
              orderedQuantity: item.quantity,
              receivedAndReserved: alreadyReserved,
              inventoryQuantity: inventoryQuantityBefore,
              inventoryReserved: inventoryReservedBefore,
            },
            after: {
              orderCode: order.orderCode,
              product: productName,
              sku: item.variant.sku,
              orderedQuantity: item.quantity,
              receivedAndReserved: alreadyReserved + quantity,
              addedForOrder: quantity,
              reusedQuantity,
              importedQuantity,
              inventoryQuantity: inventoryQuantityBefore + importedQuantity,
              inventoryReserved: inventoryReservedBefore + quantity,
              inventoryMode: 'ORDER_ON_REQUEST',
            },
          },
        });
        return {
          orderId: order.id,
          itemId: item.id,
          addedQuantity: importedQuantity,
          reusedQuantity,
          reservedForOrder: alreadyReserved + quantity,
          orderedQuantity: item.quantity,
          remainingForOrder: item.quantity - alreadyReserved - quantity,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async syncShipment(orderId: string, actorId?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { shipment: true },
    });
    if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    const shipment = order.shipment;
    if (!shipment?.externalId)
      throw new BadRequestException('Đơn hàng chưa có mã vận đơn.');
    if (order.shippingFulfillmentMode === 'MANUAL_EXTERNAL')
      throw new BadRequestException(
        'Đơn này được giao ngoài hệ thống, không thể đồng bộ qua API hãng.',
      );
    let status: string;
    let subStatus = shipment.subStatus;
    let deliveryStatus = shipment.deliveryStatus;
    let deliveryFailureComment = shipment.deliveryFailureComment;
    let deliveryFailedAt = shipment.deliveryFailedAt;
    let cancelByUser = shipment.cancelByUser;
    let cancelComment = shipment.cancelComment;
    if (shipment.provider === 'GHN') {
      const detail = await this.logistics.getGhnShipment(
        shipment.externalId,
        shipment.environment as 'STAGING' | 'PRODUCTION',
      );
      status = detail.status;
    } else {
      const detail = await this.ahamove.detail(
        shipment.externalId,
        shipment.environment as 'STAGING' | 'PRODUCTION',
      );
      status = detail.status;
      subStatus = detail.sub_status ?? null;
      deliveryStatus =
        detail.path && detail.path.length > 1
          ? (detail.path[detail.path.length - 1]?.status ?? null)
          : null;
      const destination =
        detail.path && detail.path.length > 1
          ? detail.path[detail.path.length - 1]
          : null;
      if (destination?.status?.trim().toUpperCase() === 'FAILED') {
        deliveryFailureComment =
          destination.fail_comment?.trim().slice(0, 500) ||
          deliveryFailureComment;
        const seconds =
          typeof destination.fail_time === 'number'
            ? destination.fail_time
            : Number(destination.fail_time);
        if (Number.isFinite(seconds) && seconds > 0)
          deliveryFailedAt = new Date(seconds * 1000);
      }
      cancelByUser =
        status === 'CANCELLED' ? (detail.cancel_by_user ?? null) : null;
      cancelComment =
        status === 'CANCELLED'
          ? (detail.cancel_comment?.trim().slice(0, 500) ?? null)
          : null;
    }
    const changed =
      status !== shipment.status ||
      subStatus !== shipment.subStatus ||
      deliveryStatus !== shipment.deliveryStatus ||
      cancelByUser !== shipment.cancelByUser ||
      cancelComment !== shipment.cancelComment ||
      deliveryFailureComment !== shipment.deliveryFailureComment ||
      deliveryFailedAt?.getTime() !== shipment.deliveryFailedAt?.getTime();
    await this.prisma.orderShipment.update({
      where: { id: shipment.id },
      data: {
        status,
        subStatus,
        deliveryStatus,
        cancelByUser,
        cancelComment,
        deliveryFailureComment,
        deliveryFailedAt,
        lastSyncedAt: new Date(),
        lastError: null,
      },
    });
    if (changed)
      await this.prisma.orderEvent.create({
        data: {
          orderId,
          type: 'SHIPMENT_STATUS_CHANGED',
          source: actorId ? 'ADMIN_SYNC' : shipment.provider,
          actorId: actorId ?? null,
          message: `${shipment.provider} đồng bộ vận đơn: ${shipment.status}${shipment.subStatus ? ` · ${shipment.subStatus}` : ''} → ${status}${subStatus ? ` · ${subStatus}` : ''}${deliveryStatus ? ` · điểm giao ${deliveryStatus}` : ''}${deliveryFailureComment ? ` · Lý do giao thất bại: ${deliveryFailureComment}` : ''}${deliveryFailedAt ? ` · ${deliveryFailedAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}` : ''}.`,
          metadata: {
            provider: shipment.provider,
            externalId: shipment.externalId,
            from: {
              status: shipment.status,
              subStatus: shipment.subStatus,
              deliveryStatus: shipment.deliveryStatus,
            },
            to: {
              status,
              subStatus,
              deliveryStatus,
              cancelByUser,
              cancelComment,
              deliveryFailureComment,
              deliveryFailedAt,
            },
          },
        },
      });
    return this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, payment: true, shipment: true },
    });
  }

  async retryReturnedAhamoveShipment(orderId: string, actorId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: shippingItemsInclude, payment: true, shipment: true },
    });
    const shipment = order?.shipment;
    if (!order || !shipment)
      throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    const autoCancelledWithoutDriver = isAhamoveAutoCancelledWithoutDriver(
      shipment.status,
      shipment.cancelComment,
    );
    const returnedAfterFailedDelivery =
      shipment.subStatus === 'RETURNED' && shipment.deliveryStatus === 'FAILED';
    if (
      order.status !== 'SHIPPING' ||
      shipment.provider !== 'AHAMOVE' ||
      (!returnedAfterFailedDelivery && !autoCancelledWithoutDriver)
    ) {
      throw new ConflictException(
        'Chỉ có thể tạo chuyến Ahamove mới khi chuyến cũ tự hủy do không có tài xế hoặc đã hoàn hàng sau lần giao thất bại.',
      );
    }
    const addressSnapshot =
      shipment.adminAddressSnapshot &&
      typeof shipment.adminAddressSnapshot === 'object' &&
      !Array.isArray(shipment.adminAddressSnapshot)
        ? (shipment.adminAddressSnapshot as Record<string, unknown>)
        : null;
    const coordinates =
      typeof addressSnapshot?.latitude === 'number' &&
      typeof addressSnapshot?.longitude === 'number'
        ? {
            latitude: addressSnapshot.latitude,
            longitude: addressSnapshot.longitude,
          }
        : {
            latitude: order.shippingLatitude,
            longitude: order.shippingLongitude,
          };
    const { latitude, longitude } = coordinates;
    if (latitude == null || longitude == null)
      throw new BadRequestException(
        'Đơn hàng thiếu tọa độ địa chỉ để tạo chuyến giao lại. Hãy rà soát và chọn địa chỉ VietMap trước.',
      );
    const destination = {
      address:
        typeof addressSnapshot?.fullAddress === 'string'
          ? addressSnapshot.fullAddress
          : order.shippingAddress,
      name:
        typeof addressSnapshot?.receiverName === 'string'
          ? addressSnapshot.receiverName
          : order.receiverName,
      mobile: this.normalizeAhamovePhone(
        typeof addressSnapshot?.receiverPhone === 'string'
          ? addressSnapshot.receiverPhone
          : order.receiverPhone,
      ),
      lat: latitude,
      lng: longitude,
    };
    const savedPcPackages = savedPcBuildPackages(
      order.pcBuildShippingPackages,
      shipment.adminAddressSnapshot,
    );
    const parcels = buildShippingPackages(order.items, savedPcPackages).map((item) => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      weightGrams: item.weight,
      lengthCm: item.length,
      widthCm: item.width,
      heightCm: item.height,
    }));
    const oldExternalId = shipment.externalId;
    if (!oldExternalId)
      throw new ConflictException(
        'Vận đơn Ahamove cũ không có mã để đối chiếu.',
      );
    // Stable per failed shipment so a retry can recover a carrier-side success
    // after a network timeout instead of accidentally creating a second trip.
    const failureFingerprint = `${oldExternalId}:${shipment.deliveryFailedAt?.toISOString() ?? shipment.cancelComment ?? 'unknown-time'}`;
    const trackingNumber = `${order.orderCode}-R${createHash('sha256').update(failureFingerprint).digest('hex').slice(0, 8).toUpperCase()}`;
    const claimed = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
      );
      const current = await tx.orderShipment.findUnique({
        where: { id: shipment.id },
      });
      if (
        !current ||
        current.status !== shipment.status ||
        current.subStatus !== shipment.subStatus ||
        current.deliveryStatus !== shipment.deliveryStatus ||
        current.externalId !== oldExternalId
      )
        return false;
      await this.archiveShipmentAttempt(tx, current);
      await tx.orderShipment.update({
        where: { id: current.id },
        data: {
          attemptNumber: { increment: 1 },
          status: 'REDELIVERY_CREATING',
          lastError: null,
          shippingFee: null,
          subStatus: null,
          deliveryStatus: null,
          deliveryFailureComment: null,
          deliveryFailedAt: null,
          cancelByUser: null,
          cancelComment: null,
          externalId: null,
          trackingUrl: null,
        },
      });
      await this.writeShipmentFeeFields(tx, 'order_shipments', current.id, { quotedFee: null });
      return true;
    });
    if (!claimed)
      throw new ConflictException(
        'Đơn đang được xử lý giao lại ở một phiên khác. Hãy tải lại trang.',
      );
    try {
      const environment = shipment.environment as 'STAGING' | 'PRODUCTION';
      const existing = await this.ahamove.findByTracking(trackingNumber);
      const created = existing[0]
        ? {
            orderId: existing[0]._id,
            status: existing[0].status,
            trackingUrl: (
              await this.ahamove.trackingUrl(existing[0]._id, environment)
            ).url,
            fee: null,
          }
        : await this.ahamove.create({
            destination,
            parcels,
            orderCode: order.orderCode,
            trackingNumber,
            codAmount:
              order.payment?.method === 'COD' ? Number(order.totalAmount) : 0,
            serviceId: shipment.serviceId ?? order.shippingServiceId ?? '',
            paymentMethod: 'BALANCE',
          });
      await this.prisma.orderShipment.update({
        where: { id: shipment.id },
        data: {
          status: created.status,
          subStatus: null,
          deliveryStatus: null,
          deliveryFailureComment: null,
          deliveryFailedAt: null,
          cancelByUser: null,
          cancelComment: null,
          externalId: created.orderId,
          trackingUrl: created.trackingUrl,
          lastSyncedAt: new Date(),
          lastError: null,
        },
      });
      await this.prisma.orderEvent.create({
        data: {
          orderId,
          type: 'SHIPMENT_REDELIVERY_CREATED',
          source: 'ADMIN',
          actorId,
          message: autoCancelledWithoutDriver
            ? `Admin tạo chuyến Ahamove thay thế ${created.orderId} cho đơn ${order.orderCode} sau khi chuyến cũ tự hủy vì không có tài xế nhận đơn.`
            : `Admin tạo chuyến Ahamove giao lại ${created.orderId} cho đơn ${order.orderCode} sau khi hàng hoàn về.`,
          metadata: {
            provider: 'AHAMOVE',
            previousExternalId: oldExternalId,
            externalId: created.orderId,
            trackingNumber,
            status: created.status,
            reason: autoCancelledWithoutDriver
              ? 'AUTO_CANCEL_NO_DRIVER'
              : 'RETURNED_AFTER_FAILED_DELIVERY',
            confirmedAddress: order.shippingAddress,
          },
        },
      });
      return this.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true, payment: true, shipment: true },
      });
    } catch (error) {
      await this.prisma.orderShipment.updateMany({
        where: { id: shipment.id, status: 'REDELIVERY_CREATING' },
        data: {
          status: 'ERROR',
          lastError: (error instanceof Error
            ? error.message
            : 'Không tạo được chuyến giao lại.'
          ).slice(0, 500),
        },
      });
      throw error;
    }
  }

  async getShipmentOperations(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { shipment: true, payment: true },
    });
    const shipment = order?.shipment;
    if (!order || !shipment?.externalId)
      throw new BadRequestException('Đơn hàng chưa có mã vận đơn.');
    if (order.shippingFulfillmentMode === 'MANUAL_EXTERNAL')
      throw new BadRequestException(
        'Đơn này được giao ngoài hệ thống, không hỗ trợ thao tác API hãng.',
      );
    if (shipment.provider === 'GHN') {
      const [detail, feeResult] = await Promise.all([
        this.logistics.getGhnShipment(
          shipment.externalId,
          shipment.environment as 'STAGING' | 'PRODUCTION',
        ),
        this.logistics
          .getGhnFees(
            shipment.externalId,
            shipment.environment as 'STAGING' | 'PRODUCTION',
          )
          .then((fees) => ({ fees }))
          .catch((error: unknown) => ({
            feeError:
              error instanceof Error
                ? error.message
                : 'Chưa lấy được chi tiết phí.',
          })),
      ]);
      return {
        provider: 'GHN',
        detail,
        fees: 'fees' in feeResult ? feeResult.fees : null,
        feesError: 'feeError' in feeResult ? feeResult.feeError : null,
        codAmount: detail.codAmount,
        trackingUrl: shipment.trackingUrl,
      };
    }
    const [detail, tracking] = await Promise.all([
      this.ahamove.detail(
        shipment.externalId,
        shipment.environment as 'STAGING' | 'PRODUCTION',
      ),
      this.ahamove
        .trackingUrl(
          shipment.externalId,
          shipment.environment as 'STAGING' | 'PRODUCTION',
        )
        .then((result) => result.url)
        .catch(() => shipment.trackingUrl),
    ]);
    return { provider: 'AHAMOVE', detail, fees: null, trackingUrl: tracking };
  }

  async reconcileShipmentFee(
    orderId: string,
    adminId: string,
    dto: ReconcileShipmentFeeDto,
  ) {
    if (!(await this.shipmentFeeColumnsExist()))
      throw new ServiceUnavailableException(
        'Đối soát phí chưa sẵn sàng trên DEV. Cần áp dụng migration trước.',
      );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
      );
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { shipment: true, items: true },
      });
      if (!order?.shipment)
        throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      const shipment = order.shipment;
      const currentAttempt = shipment.attemptNumber === dto.attemptNumber;
      const archivedAttempt = currentAttempt
        ? null
        : await tx.orderShipmentAttempt.findUnique({
            where: {
              orderId_attemptNumber: {
                orderId,
                attemptNumber: dto.attemptNumber,
              },
            },
          });
      const target = currentAttempt ? shipment : archivedAttempt;
      if (!target) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      const table = currentAttempt
        ? 'order_shipments'
        : 'order_shipment_attempts';
      const feeFields = await this.readShipmentFeeFields(tx, table, target.id);
      if (!feeFields) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      const before = {
        provider: target.provider,
        attemptNumber: dto.attemptNumber,
        customerShippingFee: Number(order.shippingFee),
        quotedFee: feeFields.quotedFee == null ? null : Number(feeFields.quotedFee),
        reportedFee: feeFields.reportedFee == null
          ? feeFields.manualFee == null ? null : Number(feeFields.manualFee)
          : Number(feeFields.reportedFee),
        finalFee: feeFields.finalFee == null ? null : Number(feeFields.finalFee),
        reconciledAt: feeFields.reconciledAt?.toISOString() ?? null,
        note: feeFields.note,
      };
      const reconciledAt = new Date();
      await this.writeShipmentFeeFields(tx, table, target.id, {
        quotedFee: feeFields.quotedFee == null ? null : Number(feeFields.quotedFee),
        finalFee: dto.finalFee,
        reconciledAt,
        reconciledById: adminId,
        note: dto.note,
      });
      const after = {
        ...before,
        finalFee: dto.finalFee,
        reconciledAt: reconciledAt.toISOString(),
        reconciledById: adminId,
        note: dto.note,
      };
      await tx.orderEvent.create({
        data: {
          orderId,
          type: 'SHIPMENT_FEE_RECONCILED',
          source: 'ADMIN',
          actorId: adminId,
          message: `Admin đối soát cước lần giao ${dto.attemptNumber} (${target.provider}): ${dto.finalFee.toLocaleString('vi-VN')}₫. Phí khách trả giữ nguyên.`,
          metadata: {
            attemptNumber: dto.attemptNumber,
            provider: target.provider,
            customerShippingFee: Number(order.shippingFee),
            quotedFee: before.quotedFee,
            reportedFee: before.reportedFee,
            reconciledFee: dto.finalFee,
            note: dto.note,
          },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'ORDER_SHIPMENT_FEE_RECONCILED',
          resourceType: 'ORDER',
          resourceId: orderId,
          before,
          after,
        },
      });
      return {
        orderId,
        attemptNumber: dto.attemptNumber,
        provider: target.provider,
        customerShippingFee: Number(order.shippingFee),
        quotedFee: before.quotedFee,
        reportedFee: before.reportedFee,
        reconciledShippingFee: dto.finalFee,
        feeReconciledAt: reconciledAt,
        feeReconciledById: adminId,
        feeReconciliationNote: dto.note,
      };
    });
  }

  async listShipmentFeeReconciliation(query: {
    page?: string;
    limit?: string;
    dateFrom?: string;
    dateTo?: string;
    provider?: string;
    status?: string;
    q?: string;
  }) {
    if (!(await this.shipmentFeeColumnsExist()))
      throw new ServiceUnavailableException(
        'Đối soát phí chưa sẵn sàng trên DEV. Cần áp dụng migration trước.',
      );
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const provider = ['GHN', 'AHAMOVE', 'MANUAL'].includes(query.provider ?? '')
      ? query.provider
      : undefined;
    const status = ['WITH_FEES', 'MISSING_FEES'].includes(query.status ?? '')
      ? query.status
      : undefined;
    const parseDate = (value?: string, endOfDay = false) => {
      if (!value) return undefined;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new BadRequestException('Ngày lọc không hợp lệ.');
      const date = new Date(
        `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+07:00`,
      );
      const calendarDate = new Date(`${value}T00:00:00.000Z`);
      if (
        Number.isNaN(date.getTime()) ||
        Number.isNaN(calendarDate.getTime()) ||
        calendarDate.toISOString().slice(0, 10) !== value
      )
        throw new BadRequestException('Ngày lọc không hợp lệ.');
      return date;
    };
    const dateFrom = parseDate(query.dateFrom);
    const dateTo = parseDate(query.dateTo, true);
    if (dateFrom && dateTo && dateFrom > dateTo)
      throw new BadRequestException(
        'Ngày bắt đầu không được sau ngày kết thúc.',
      );
    const filters: Prisma.Sql[] = [];
    if (dateFrom) filters.push(Prisma.sql`"orderCreatedAt" >= ${dateFrom}`);
    if (dateTo) filters.push(Prisma.sql`"orderCreatedAt" <= ${dateTo}`);
    if (provider) filters.push(Prisma.sql`"provider" = ${provider}`);
    const q = query.q?.trim().slice(0, 120);
    if (q) {
      const search = `%${q}%`;
      filters.push(
        Prisma.sql`("orderCode" ILIKE ${search} OR "providerName" ILIKE ${search} OR "externalId" ILIKE ${search} OR "trackingCode" ILIKE ${search})`,
      );
    }
    if (status === 'WITH_FEES')
      filters.push(Prisma.sql`COALESCE("finalFee", "reportedFee", "quotedFee") IS NOT NULL`);
    if (status === 'MISSING_FEES')
      filters.push(Prisma.sql`COALESCE("finalFee", "reportedFee", "quotedFee") IS NULL`);
    const where = filters.length
      ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}`
      : Prisma.empty;
    const cte = Prisma.sql`
      WITH attempts AS (
        SELECT o.id AS "orderId", o.order_code AS "orderCode", o.status AS "orderStatus", o.created_at AS "orderCreatedAt",
          o.shipping_fee AS "customerFee", s.provider, COALESCE(s.provider_name, s.provider) AS "providerName",
          s.service_id AS "serviceId", s.external_id AS "externalId", s.manual_tracking_code AS "trackingCode",
          s.attempt_number AS "attemptNumber", s.status AS "shipmentStatus", s.manual_status AS "manualStatus",
          s.quoted_shipping_fee AS "quotedFee", COALESCE(s.shipping_fee, s.manual_shipping_fee) AS "reportedFee",
          s.reconciled_shipping_fee AS "finalFee", s.fee_reconciled_at AS "feeReconciledAt",
          s.fee_reconciled_by_id AS "feeReconciledById", s.fee_reconciliation_note AS "feeReconciliationNote",
          s.created_at AS "attemptCreatedAt"
        FROM order_shipments s JOIN orders o ON o.id = s.order_id
        WHERE NOT (s.provider = 'MANUAL' AND s.status = 'AWAITING_ADMIN' AND s.manual_status IS NULL
          AND s.manual_tracking_code IS NULL AND s.manual_shipping_fee IS NULL)
        UNION ALL
        SELECT o.id, o.order_code, o.status, o.created_at, o.shipping_fee, a.provider, COALESCE(a.provider_name, a.provider),
          a.service_id, a.external_id, a.manual_tracking_code, a.attempt_number, a.status, a.manual_status,
          a.quoted_shipping_fee, COALESCE(a.shipping_fee, a.manual_shipping_fee), a.reconciled_shipping_fee,
          a.fee_reconciled_at, a.fee_reconciled_by_id, a.fee_reconciliation_note, a.attempt_created_at
        FROM order_shipment_attempts a JOIN orders o ON o.id = a.order_id
      ), all_order_costs AS (
        SELECT "orderId", MAX("customerFee") AS "customerFee", COUNT(*) AS "attemptCount",
          COUNT(*) FILTER (WHERE "feeReconciledAt" IS NOT NULL) AS "reconciledCount",
          COUNT(COALESCE("finalFee", "reportedFee", "quotedFee")) AS "availableFeeCount",
          SUM(COALESCE("finalFee", "reportedFee", "quotedFee")) AS "currentFeeTotal",
          MAX("attemptNumber") AS "latestAttemptNumber"
        FROM attempts GROUP BY "orderId"
      ), scoped AS (SELECT * FROM attempts ${where})`;
    const [rows, counts, aggregate] = await Promise.all([
      this.prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`${cte}, matching_orders AS (
        SELECT "orderId", MAX("orderCreatedAt") AS "orderCreatedAt"
        FROM scoped GROUP BY "orderId"
      ), page_orders AS (
        SELECT * FROM matching_orders ORDER BY "orderCreatedAt" DESC, "orderId"
        LIMIT ${limit} OFFSET ${(page - 1) * limit}
      )
        SELECT a.*, u.full_name AS "feeReconciledByName",
          (c."attemptCount" = c."reconciledCount") AS "orderFullyReconciled",
          CASE WHEN c."attemptCount" = c."availableFeeCount" THEN c."currentFeeTotal" ELSE NULL END AS "orderCarrierFeeTotal",
          (c."attemptCount" = c."availableFeeCount") AS "orderFeesAvailable",
          c."latestAttemptNumber" AS "latestAttemptNumber",
          CASE WHEN c."attemptCount" = c."availableFeeCount" THEN c."currentFeeTotal" - c."customerFee" ELSE NULL END AS "orderDifference"
        FROM attempts a
        JOIN page_orders p ON p."orderId" = a."orderId"
        LEFT JOIN users u ON u.id = a."feeReconciledById"
        JOIN all_order_costs c ON c."orderId" = a."orderId"
        ORDER BY p."orderCreatedAt" DESC, a."orderId", a."attemptNumber" DESC`),
      this.prisma.$queryRaw<
        Array<{ total: bigint | number; orders: bigint | number }>
      >(Prisma.sql`${cte}
        SELECT COUNT(DISTINCT "orderId") AS total, COUNT(DISTINCT "orderId") AS orders FROM scoped`),
      this.prisma.$queryRaw<
        Array<Record<string, unknown>>
      >(Prisma.sql`${cte}, matching_orders AS (SELECT DISTINCT "orderId" FROM scoped), per_order AS (
        SELECT a."orderId", MAX(a."customerFee") AS "customerFee", COUNT(*) AS "attemptCount",
          COUNT(COALESCE(a."finalFee", a."reportedFee", a."quotedFee")) AS "availableFeeCount",
          SUM(COALESCE(a."finalFee", a."reportedFee", a."quotedFee")) AS "carrierFeeTotal"
        FROM attempts a JOIN matching_orders m ON m."orderId" = a."orderId" GROUP BY a."orderId"
      ) SELECT COUNT(*) AS orders,
        COUNT(*) FILTER (WHERE "attemptCount" = "availableFeeCount") AS "ordersWithCarrierFees",
        COUNT(*) FILTER (WHERE "attemptCount" <> "availableFeeCount") AS "ordersMissingCarrierFees",
        COALESCE(SUM("customerFee") FILTER (WHERE "attemptCount" = "availableFeeCount"), 0) AS "customerFeeTotal",
        COALESCE(SUM("carrierFeeTotal") FILTER (WHERE "attemptCount" = "availableFeeCount"), 0) AS "carrierFeeTotal",
        COALESCE(SUM("carrierFeeTotal" - "customerFee") FILTER (WHERE "attemptCount" = "availableFeeCount"), 0) AS "differenceTotal"
      FROM per_order`),
    ]);
    const total = Number(counts[0]?.total ?? 0);
    const totals = aggregate[0] ?? {};
    return {
      data: rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            typeof value === 'bigint' ? Number(value) : value,
          ]),
        ),
      ),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        orderCount: Number(counts[0]?.orders ?? 0),
        ordersWithCarrierFees: Number(totals.ordersWithCarrierFees ?? 0),
        ordersMissingCarrierFees: Number(totals.ordersMissingCarrierFees ?? 0),
        customerFeeTotal: Number(totals.customerFeeTotal ?? 0),
        carrierFeeTotal: Number(totals.carrierFeeTotal ?? 0),
        differenceTotal: Number(totals.differenceTotal ?? 0),
      },
    };
  }

  async shipmentAction(
    orderId: string,
    action: 'cancel' | 'return' | 'redeliver' | 'cod',
    codAmount?: number,
    actorId?: string,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { shipment: true },
    });
    const shipment = order?.shipment;
    if (!order || !shipment?.externalId)
      throw new BadRequestException('Đơn hàng chưa có mã vận đơn.');
    const environment = shipment.environment as 'STAGING' | 'PRODUCTION';
    if (action === 'cancel') {
      if (shipment.provider === 'GHN')
        await this.logistics.cancelGhnShipment(
          shipment.externalId,
          environment,
        );
      else await this.ahamove.cancel(shipment.externalId, environment);
      await this.prisma.orderShipment.update({
        where: { id: shipment.id },
        data: {
          status: 'CANCELLED',
          lastSyncedAt: new Date(),
          lastError: null,
        },
      });
    } else {
      if (shipment.provider !== 'GHN')
        throw new BadRequestException('Thao tác này hiện chỉ được GHN hỗ trợ.');
      if (action === 'return')
        await this.logistics.returnGhnShipment(
          shipment.externalId,
          environment,
        );
      else if (action === 'redeliver')
        await this.logistics.redeliverGhnShipment(
          shipment.externalId,
          environment,
        );
      else if (action === 'cod')
        await this.logistics.updateGhnCod(
          shipment.externalId,
          environment,
          codAmount ?? -1,
        );
      await this.syncShipment(orderId, actorId);
    }
    await this.prisma.orderEvent.create({
      data: {
        orderId,
        type: 'SHIPMENT_ADMIN_ACTION',
        source: 'ADMIN',
        actorId: actorId ?? null,
        message: `Admin thực hiện thao tác ${action} với vận đơn ${shipment.externalId}.`,
        metadata: {
          provider: shipment.provider,
          externalId: shipment.externalId,
          action,
          codAmount: codAmount ?? null,
        },
      },
    });
    return this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, payment: true, shipment: true },
    });
  }

  async getShipmentPrintUrl(orderId: string, size: 'A5' | '80x80' | '52x70') {
    const shipment = await this.prisma.orderShipment.findUnique({
      where: { orderId },
    });
    if (!shipment?.externalId || shipment.provider !== 'GHN')
      throw new BadRequestException('Chỉ hỗ trợ in vận đơn GHN đã được tạo.');
    return this.logistics.getGhnPrintUrl(
      shipment.externalId,
      shipment.environment as 'STAGING' | 'PRODUCTION',
      size,
    );
  }

  private async cancelCarrierShipment(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { shipment: true },
    });
    const shipment = order?.shipment;
    if (!shipment?.externalId) return;
    // Carrier webhooks can cancel a shipment before an admin cancels the order.
    // Do not issue a second cancellation request: some carriers reject it (Ahamove 406),
    // which would otherwise prevent the order transaction from releasing inventory.
    if (
      ['CANCEL', 'CANCELLED', 'CANCELED'].includes(
        shipment.status.trim().toUpperCase(),
      )
    )
      return;
    if (shipment.provider === 'GHN') {
      await this.logistics.cancelGhnShipment(
        shipment.externalId,
        shipment.environment as 'STAGING' | 'PRODUCTION',
      );
    } else {
      await this.ahamove.cancel(
        shipment.externalId,
        shipment.environment as 'STAGING' | 'PRODUCTION',
      );
    }
    await this.prisma.orderShipment.update({
      where: { id: shipment.id },
      data: { status: 'CANCELLED', lastSyncedAt: new Date() },
    });
  }

  async create(
    userId: string | undefined,
    dto: CreateOrderDto,
    clientIp = '127.0.0.1',
  ) {
    return this.createAttempt(userId, dto, clientIp, 0);
  }

  private async createAttempt(
    userId: string | undefined,
    dto: CreateOrderDto,
    clientIp: string,
    serializationRetryAttempt: number,
  ) {
    if (dto.couponCode && !userId) throw new BadRequestAppException(ErrorCode.AUTH_UNAUTHORIZED);
    const lines = this.mergeLines(dto.items);
    const address = await this.logistics.resolveCheckoutAddress(
      dto.shippingProvinceCode,
      dto.shippingWardCode,
      dto.shippingAddressFormat,
      dto.shippingDistrictCode,
    );
    const fullShippingAddress = [
      dto.shippingAddressDetail.trim(),
      address.wardName,
      address.districtName,
      address.provinceName,
    ]
      .filter(Boolean)
      .join(', ');

    const prior = await this.findIdempotentOrder(userId, dto.idempotencyKey);
    if (prior) return this.withPaymentUrl(prior, clientIp);
    if (dto.paymentMethod === 'VNPAY' && !(await this.vnpay.isConfigured())) {
      throw new BadRequestAppException(ErrorCode.PAYMENT_NOT_CONFIGURED);
    }

    let selected: ShippingOption | null | undefined;
    let unavailable = '';
    if (dto.requiresShippingConfirmation) {
      if (
        dto.paymentMethod !== 'COD' ||
        (await this.fallbackShippingOption(
          address.addressFormat,
          address.provinceCode,
        ))
      ) {
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'shippingProvider',
            message:
              'Yêu cầu gọi xác nhận chỉ dùng COD khi tỉnh/thành chưa được cấu hình phí giao hàng dự phòng.',
          },
        ]);
      }
    } else if (dto.shippingProvider === 'MANUAL') {
      selected =
        (await this.fallbackShippingOption(
          address.addressFormat,
          address.provinceCode,
        )) ?? undefined;
    } else {
      const result = await this.shippingOptions(userId, dto);
      selected = result.options.find(
        (option) =>
          option.provider === dto.shippingProvider &&
          option.serviceId === (dto.shippingServiceId ?? null),
      );
      unavailable = result.unavailable[0] ?? '';
    }
    if (!dto.requiresShippingConfirmation) {
      if (!selected)
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'shippingProvider',
            message:
              unavailable ||
              'Phí giao hàng dự phòng chưa được cấu hình cho tỉnh/thành đã chọn.',
          },
        ]);
      if (dto.expectedShippingFee !== selected.fee)
        throw new ConflictException(
          'Phí giao hàng dự phòng vừa thay đổi. Vui lòng kiểm tra lại tổng tiền.',
        );
    }
    const selectedShipping = selected
      ? {
          fee: selected.fee,
          environment: selected.environment,
          serviceId: selected.serviceId,
        }
      : null;

    try {
      const order = await this.prisma.$transaction(
        async (tx) => {
          const ids = lines.map((line) => line.variantId).sort();
          await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT id FROM "product_variants"
            WHERE id IN (${Prisma.join(ids)})
            ORDER BY id
            FOR UPDATE
          `);

          const variants = await tx.productVariant.findMany({
            where: { id: { in: ids }, deletedAt: null },
            include: {
              product: {
                include: {
                  brand: true,
                  images: { orderBy: { sortOrder: 'asc' }, take: 1 },
                },
              },
              optionValues: {
                include: { value: { include: { option: true } } },
              },
              discounts: true,
            },
          });
          const variantMap = new Map(
            variants.map((variant) => [variant.id, variant]),
          );
          if (variants.length !== ids.length) {
            throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);
          }

          let subtotal = 0;
          const pricedLines: CouponLine[] = [];
          for (const line of lines) {
            const variant = variantMap.get(line.variantId)!;
            if (
              variant.status !== 'ACTIVE' ||
              variant.product.status !== ProductStatus.PUBLISHED ||
              variant.product.deletedAt !== null
            ) {
              throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
                {
                  field: 'items',
                  message: `${variant.product.name} hiện không thể đặt hàng.`,
                },
              ]);
            }
            if (variant.pricingMode === PricingMode.CONTACT) {
              throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
                {
                  field: 'items',
                  message: `${variant.product.name} có giá liên hệ và không thể thanh toán trực tuyến.`,
                },
              ]);
            }
            const unitPrice = getEffectivePrice(variant) ?? 0;
            if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
              throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
                {
                  field: 'items',
                  message: `Giá của ${variant.product.name} không hợp lệ.`,
                },
              ]);
            }
            if (
              this.toCents(unitPrice) !== this.toCents(line.expectedUnitPrice)
            ) {
              throw new ConflictAppException(ErrorCode.ORDER_PRICE_CHANGED);
            }
            const lineSubtotal = unitPrice * line.quantity;
            subtotal += lineSubtotal;
            pricedLines.push({ subtotal: this.fromCents(this.toCents(lineSubtotal)), vatRate: variant.product.vatRate ?? 10, discounted: unitPrice < Number(variant.price) });
          }
          subtotal = this.fromCents(this.toCents(subtotal));
          let coupon: CouponRecord | null = null;
          let couponResult = { eligibleSubtotal: 0, discountAmount: 0, allocations: lines.map(() => 0), vatAmount: 0 };
          if (dto.couponCode) {
            const normalizedCode = dto.couponCode.trim().toUpperCase();
            await tx.$queryRaw(Prisma.sql`SELECT id FROM coupons WHERE code = ${normalizedCode} FOR UPDATE`);
            const candidate = await tx.coupon.findUnique({ where: { code: normalizedCode } });
            if (!candidate) throw new BadRequestAppException(ErrorCode.COUPON_NOT_FOUND);
            couponResult = calculateCouponDiscount(candidate, pricedLines, candidate.allowOnDiscountedProducts);
            coupon = await this.requireApplicableCoupon(tx, userId!, dto.couponCode, couponResult.eligibleSubtotal);
            couponResult = calculateCouponDiscount(coupon, pricedLines, coupon.allowOnDiscountedProducts);
          } else {
            couponResult = calculateCouponDiscount({ discountType: 'FIXED', discountValue: 0 }, pricedLines, true);
          }
          const vatAmount = this.fromCents(this.toCents(couponResult.vatAmount));
          const totalAmount = subtotal - couponResult.discountAmount + vatAmount + (selectedShipping?.fee ?? 0);

          const order = await tx.order.create({
            data: {
              orderCode: this.createOrderCode(),
              idempotencyKey: dto.idempotencyKey,
              status: 'PENDING',
              expiresAt:
                dto.paymentMethod === 'VNPAY'
                  ? new Date(Date.now() + 15 * 60 * 1000)
                  : null,
              receiverName: dto.receiverName.trim(),
              receiverPhone: dto.receiverPhone.trim(),
              receiverEmail: dto.receiverEmail.trim().toLowerCase(),
              shippingAddressFormat: address.addressFormat,
              shippingProvinceCode: address.provinceCode,
              shippingProvince: address.provinceName,
              shippingDistrictCode: address.districtCode,
              shippingDistrict: address.districtName,
              shippingWardCode: address.wardCode,
              shippingWard: address.wardName,
              shippingAddressDetail: dto.shippingAddressDetail.trim(),
              shippingAddress: fullShippingAddress,
              customerShippingAddress: fullShippingAddress,
              note: dto.note?.trim() || null,
              invoiceRequested: Boolean(dto.invoice),
              invoiceBuyerType: dto.invoice?.buyerType ?? null,
              invoiceUsesShippingInfo:
                dto.invoice?.buyerType === 'PERSONAL' &&
                dto.invoice.usesShippingInfo,
              invoiceName: dto.invoice
                ? dto.invoice.buyerType === 'PERSONAL' &&
                  dto.invoice.usesShippingInfo
                  ? dto.receiverName.trim()
                  : (dto.invoice.name?.trim() ?? null)
                : null,
              invoiceTaxCode: dto.invoice?.taxCode?.trim() || null,
              invoiceAddress: dto.invoice
                ? dto.invoice.buyerType === 'PERSONAL' &&
                  dto.invoice.usesShippingInfo
                  ? fullShippingAddress
                  : (dto.invoice.address?.trim() ?? null)
                : null,
              invoiceEmail: dto.invoice
                ? dto.invoice.buyerType === 'PERSONAL' &&
                  dto.invoice.usesShippingInfo
                  ? dto.receiverEmail.trim().toLowerCase()
                  : (dto.invoice.email?.trim().toLowerCase() ?? null)
                : null,
              invoiceRepresentative:
                dto.invoice?.representative?.trim() || null,
              subtotal,
              vatAmount,
              discountAmount: couponResult.discountAmount,
              couponId: coupon?.id ?? null,
              shippingFee: selectedShipping?.fee ?? 0,
              totalAmount,
              shippingProvider: selected?.provider ?? null,
              shippingServiceId: selectedShipping?.serviceId ?? null,
              shippingEnvironment: selectedShipping?.environment ?? null,
              shippingFulfillmentMode:
                selected?.provider === 'MANUAL'
                  ? 'PENDING_PROVIDER'
                  : 'INTEGRATED',
              requiresShippingConfirmation: dto.requiresShippingConfirmation,
              shippingLatitude: dto.destinationLatitude ?? null,
              shippingLongitude: dto.destinationLongitude ?? null,
              userId: userId ?? null,
              items: {
                create: lines.map((line, index) => {
                  const variant = variantMap.get(line.variantId)!;
                  const unitPrice = getEffectivePrice(variant)!;
                  const lineSubtotal = this.fromCents(
                    this.toCents(unitPrice * line.quantity),
                  );
                  return {
                    variantId: variant.id,
                    quantity: line.quantity,
                    unitPrice,
                    subtotal: lineSubtotal,
                    vatRate: variant.product.vatRate ?? 10,
                    vatAmount: this.calculateVatAmount(
                      lineSubtotal - couponResult.allocations[index],
                      variant.product.vatRate ?? 10,
                    ),
                    productSnapshot: {
                      productId: variant.product.id,
                      productName: variant.product.name,
                      productSlug: variant.product.slug,
                      brandName: variant.product.brand?.name ?? null,
                      variantId: variant.id,
                      sku: variant.sku,
                      variantOptions: variant.optionValues.map(
                        (optionValue) => ({
                          name: optionValue.value.option.name,
                          value: optionValue.value.value,
                        }),
                      ),
                      imageKey: variant.product.images[0]?.storageKey ?? null,
                      shippingWeightGrams: variant.shippingWeightGrams,
                      shippingLengthCm: variant.shippingLengthCm,
                      shippingWidthCm: variant.shippingWidthCm,
                      shippingHeightCm: variant.shippingHeightCm,
                      ...(line.pcBuild ? { pcBuild: line.pcBuild } : {}),
                    },
                  };
                }),
              },
              payment: {
                create: {
                  method: dto.paymentMethod,
                  status: 'PENDING',
                  amount: totalAmount,
                },
              },
              ...(selected
                ? {
                    shipment: {
                      create: {
                        provider: selected.provider,
                        serviceId: selectedShipping!.serviceId,
                        environment: selectedShipping!.environment,
                        status:
                          selected.provider === 'MANUAL'
                            ? 'AWAITING_ADMIN'
                            : 'NOT_CREATED',
                      },
                    },
                  }
                : {}),
            },
            include: orderInclude,
          });
          if (selected && selected.provider !== 'MANUAL' && order.shipment) {
            await this.writeShipmentFeeFields(
              tx,
              'order_shipments',
              order.shipment.id,
              { quotedFee: selectedShipping?.fee ?? null },
            );
          }

          await tx.orderEvent.create({
            data: {
              orderId: order.id,
              type: 'ORDER_CREATED',
              source: 'CUSTOMER',
              actorId: userId ?? null,
              message: `Đơn hàng ${order.orderCode} được tạo.`,
              metadata: {
                orderCode: order.orderCode,
                status: order.status,
                paymentMethod: dto.paymentMethod,
                invoiceRequested: Boolean(dto.invoice),
                invoiceBuyerType: dto.invoice?.buyerType ?? null,
                couponCode: coupon?.code ?? null,
                discountAmount: couponResult.discountAmount,
              },
            },
          });
          await this.notifications.recordForAdmins(tx, {
            type: dto.requiresShippingConfirmation
              ? 'ORDER_ISSUE'
              : 'ORDER_CREATED',
            title: dto.requiresShippingConfirmation
              ? 'Cần gọi xác nhận phí giao hàng'
              : 'Có đơn hàng mới',
            body: `${
              dto.requiresShippingConfirmation
                ? `${order.orderCode} · Gọi ${order.receiverPhone} để xác nhận địa chỉ và phí COD.`
                : `${order.orderCode} · ${Number(order.totalAmount).toLocaleString('vi-VN')}₫`
            }${dto.invoice ? ' · Khách yêu cầu hóa đơn' : ''}`,
            href: `/admin/orders/${order.id}`,
            dedupeKey: `order:${order.id}:${dto.requiresShippingConfirmation ? 'shipping-call' : 'created'}`,
          });

          if (dto.paymentMethod === 'COD')
            await this.confirmations.enqueue(tx, order.id);

          for (const item of order.items) {
            const variant = variantMap.get(item.variantId)!;
            if (variant.inventoryMode !== InventoryMode.TRACKED) continue;

            const inventoryRows = await tx.$queryRaw<
              Array<{
                warehouse_id: string;
                quantity: number;
                reserved_quantity: number;
              }>
            >(Prisma.sql`
              SELECT warehouse_id, quantity, reserved_quantity
              FROM "inventories"
              WHERE variant_id = ${variant.id}
              ORDER BY created_at, warehouse_id
              FOR UPDATE
            `);
            let remaining = item.quantity;
            for (const inventory of inventoryRows) {
              const available = Math.max(
                0,
                inventory.quantity - inventory.reserved_quantity,
              );
              const reserveQuantity = Math.min(remaining, available);
              if (reserveQuantity === 0) continue;
              await tx.inventory.update({
                where: {
                  variantId_warehouseId: {
                    variantId: variant.id,
                    warehouseId: inventory.warehouse_id,
                  },
                },
                data: { reservedQuantity: { increment: reserveQuantity } },
              });
              await tx.stockMovement.create({
                data: {
                  type: 'RESERVE',
                  quantity: reserveQuantity,
                  referenceType: 'ORDER',
                  referenceId: order.id,
                  note: `Giữ hàng cho đơn ${order.orderCode}`,
                  variantId: variant.id,
                  warehouseId: inventory.warehouse_id,
                  createdById: userId ?? null,
                  quantityBefore: inventory.quantity,
                  quantityAfter: inventory.quantity,
                  reservedBefore: inventory.reserved_quantity,
                  reservedAfter: inventory.reserved_quantity + reserveQuantity,
                },
              });
              await tx.orderInventoryReservation.create({
                data: {
                  orderItemId: item.id,
                  variantId: variant.id,
                  warehouseId: inventory.warehouse_id,
                  quantity: reserveQuantity,
                },
              });
              remaining -= reserveQuantity;
              if (remaining === 0) break;
            }
            if (remaining > 0) {
              throw new BadRequestAppException(ErrorCode.PRODUCT_OUT_OF_STOCK, [
                {
                  field: 'items',
                  message: `${variant.product.name} không đủ tồn kho khả dụng để đặt ${item.quantity}.`,
                },
              ]);
            }
          }

          if (coupon && userId) {
            await tx.couponUsage.create({ data: { couponId: coupon.id, userId, orderId: order.id } });
            await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
          }

          return order;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      if (dto.paymentMethod === 'COD') {
        void this.confirmations
          .dispatchForOrder(order.id)
          .catch((error: unknown) =>
            this.logger.error(
              `Cannot dispatch order confirmation for ${order.id}`,
              error instanceof Error ? error.stack : undefined,
            ),
          );
      }
      void this.notifications
        .publishDedupeKey(
          `order:${order.id}:${dto.requiresShippingConfirmation ? 'shipping-call' : 'created'}`,
        )
        .catch((error: unknown) =>
          this.logger.error(
            `Cannot create admin notification for order ${order.id}`,
            error instanceof Error ? error.stack : undefined,
          ),
        );
      return this.withPaymentUrl(order, clientIp);
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        const duplicate = await this.findIdempotentOrder(
          userId,
          dto.idempotencyKey,
        );
        if (duplicate) return this.withPaymentUrl(duplicate, clientIp);
      }
      if (isOrderSerializationConflict(error)) {
        if (serializationRetryAttempt < MAX_ORDER_SERIALIZATION_RETRIES) {
          await new Promise((resolve) =>
            setTimeout(
              resolve,
              ORDER_SERIALIZATION_RETRY_BASE_DELAY_MS *
                2 ** serializationRetryAttempt,
            ),
          );
          return this.createAttempt(
            userId,
            dto,
            clientIp,
            serializationRetryAttempt + 1,
          );
        }
        throw new ConflictAppException(ErrorCode.DB_CONFLICT);
      }
      throw error;
    }
  }

  async retryVnpayPayment(
    userId: string,
    orderId: string,
    clientIp = '127.0.0.1',
  ) {
    const previous = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { payment: true, items: true },
    });
    if (!previous) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    if (previous.payment?.method !== 'VNPAY')
      throw new BadRequestException('Đơn hàng này không thanh toán qua VNPay.');
    if (previous.payment.status === 'PAID')
      throw new ConflictException('Đơn hàng đã thanh toán thành công.');

    if (
      previous.status === 'PENDING' &&
      previous.payment.status === 'PENDING' &&
      previous.expiresAt &&
      previous.expiresAt > new Date()
    ) {
      return this.withPaymentUrl(
        { ...previous, payment: previous.payment },
        clientIp,
      );
    }

    if (
      previous.status !== 'CANCELLED' ||
      previous.payment.status !== 'FAILED' ||
      previous.cancelReason !== 'SYSTEM_TIMEOUT'
    ) {
      throw new ConflictException(
        'Đơn này không còn đủ điều kiện thử thanh toán lại. Vui lòng tạo đơn mới hoặc liên hệ hỗ trợ.',
      );
    }
    const idempotencyKey = this.retryPaymentIdempotencyKey(previous.id);
    const existingRetry = await this.findIdempotentOrder(
      userId,
      idempotencyKey,
    );
    if (existingRetry) {
      const retryOrder = await this.withPaymentUrl(existingRetry, clientIp);
      if (!('paymentUrl' in retryOrder) || !retryOrder.paymentUrl)
        throw new ConflictException(
          'Đơn thanh toán lại đã hết hạn. Vui lòng tạo đơn mới.',
        );
      return retryOrder;
    }
    if (!(await this.vnpay.isConfigured()))
      throw new BadRequestException(
        'Thanh toán VNPay hiện chưa được cấu hình.',
      );

    const variants = await this.prisma.productVariant.findMany({
      where: {
        id: { in: previous.items.map((item) => item.variantId) },
        deletedAt: null,
      },
      select: { id: true, price: true, salePrice: true, discounts: true },
    });
    const prices = new Map(
      variants.map((variant) => [
        variant.id,
        getEffectivePrice(variant),
      ]),
    );
    if (
      prices.size !== previous.items.length ||
      previous.items.some(
        (item) =>
          !prices.get(item.variantId) ||
          !Number.isFinite(prices.get(item.variantId)),
      )
    ) {
      throw new ConflictException(
        'Một số sản phẩm không còn giá đặt hàng hợp lệ. Vui lòng tạo đơn mới từ giỏ hàng.',
      );
    }

    const items = previous.items.map((item) => ({
      variantId: item.variantId,
      quantity: item.quantity,
      expectedUnitPrice: prices.get(item.variantId)!,
    }));
    const quoteInput: ShippingOptionsDto = {
      paymentMethod: 'VNPAY',
      items,
      receiverName: previous.receiverName,
      receiverPhone: previous.receiverPhone,
      shippingAddressFormat: previous.shippingAddressFormat as
        'CURRENT' | 'LEGACY',
      shippingProvinceCode: previous.shippingProvinceCode,
      shippingWardCode: previous.shippingWardCode,
      shippingDistrictCode: previous.shippingDistrictCode,
      shippingAddressDetail: previous.shippingAddressDetail,
      ...(previous.shippingLatitude != null
        ? { destinationLatitude: previous.shippingLatitude }
        : {}),
      ...(previous.shippingLongitude != null
        ? { destinationLongitude: previous.shippingLongitude }
        : {}),
    };
    const selected =
      previous.shippingProvider === 'MANUAL'
        ? await this.fallbackShippingOption(
            previous.shippingAddressFormat as 'CURRENT' | 'LEGACY',
            previous.shippingProvinceCode,
          )
        : (await this.shippingOptions(userId, quoteInput)).options.find(
            (option) =>
              option.provider === previous.shippingProvider &&
              option.serviceId === previous.shippingServiceId,
          );
    if (!selected)
      throw new ConflictException(
        'Không thể giữ nguyên phương thức giao hàng hoặc phí đã chọn. Vui lòng tạo đơn mới để chọn lại hình thức giao hàng.',
      );
    if (selected.fee !== Number(previous.shippingFee))
      throw new ConflictException(
        'Phí giao hàng đã thay đổi. Vui lòng tạo đơn mới để xác nhận tổng tiền hiện tại.',
      );

    return this.create(
      userId,
      {
        idempotencyKey,
        paymentMethod: 'VNPAY',
        requiresShippingConfirmation: false,
        items,
        receiverName: previous.receiverName,
        receiverPhone: previous.receiverPhone,
        receiverEmail: previous.receiverEmail,
        shippingAddressFormat: previous.shippingAddressFormat as
          'CURRENT' | 'LEGACY',
        shippingProvinceCode: previous.shippingProvinceCode,
        shippingDistrictCode: previous.shippingDistrictCode,
        shippingWardCode: previous.shippingWardCode,
        shippingAddressDetail: previous.shippingAddressDetail,
        note: previous.note ?? undefined,
        shippingProvider: selected.provider,
        shippingServiceId: selected.serviceId ?? undefined,
        expectedShippingFee: selected.fee,
        ...(previous.shippingLatitude != null
          ? { destinationLatitude: previous.shippingLatitude }
          : {}),
        ...(previous.shippingLongitude != null
          ? { destinationLongitude: previous.shippingLongitude }
          : {}),
      },
      clientIp,
    );
  }

  private retryPaymentIdempotencyKey(orderId: string) {
    const digest = createHash('sha256')
      .update(`vnpay-retry:${orderId}`)
      .digest('hex');
    const variantNibble = ((Number.parseInt(digest[16], 16) & 3) | 8).toString(
      16,
    );
    return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-${variantNibble}${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
  }

  async listAdmin(query: {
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
  }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
    const status = [
      'PENDING',
      'CONFIRMED',
      'SHIPPING',
      'COMPLETED',
      'CANCELLED',
    ].includes(query.status ?? '')
      ? query.status
      : undefined;
    const q = query.q?.trim();
    const paymentMethod = ['COD', 'VNPAY', 'MOMO', 'BANK_TRANSFER'].includes(
      query.paymentMethod ?? '',
    )
      ? query.paymentMethod
      : undefined;
    const paymentStatus = ['PENDING', 'PAID', 'FAILED', 'REFUNDED'].includes(
      query.paymentStatus ?? '',
    )
      ? query.paymentStatus
      : undefined;
    const confirmationEmailStatus = [
      'PENDING',
      'SENDING',
      'SENT',
      'FAILED',
      'SKIPPED',
    ].includes(query.confirmationEmailStatus ?? '')
      ? query.confirmationEmailStatus
      : undefined;
    const provider = ['GHN', 'AHAMOVE', 'MANUAL'].includes(
      query.shippingProvider ?? '',
    )
      ? (query.shippingProvider as 'GHN' | 'AHAMOVE' | 'MANUAL')
      : undefined;
    const fulfillmentMode = [
      'INTEGRATED',
      'PENDING_PROVIDER',
      'MANUAL_EXTERNAL',
    ].includes(query.shippingFulfillmentMode ?? '')
      ? (query.shippingFulfillmentMode as
          'INTEGRATED' | 'PENDING_PROVIDER' | 'MANUAL_EXTERNAL')
      : undefined;
    const shipmentStatus = query.shipmentStatus?.trim().slice(0, 80);
    const parseDate = (value?: string, endOfDay = false) => {
      if (!value) return undefined;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new BadRequestException('Ngày lọc đơn hàng không hợp lệ.');
      const date = new Date(
        `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+07:00`,
      );
      const calendarDate = new Date(`${value}T00:00:00.000Z`);
      if (
        Number.isNaN(date.getTime()) ||
        Number.isNaN(calendarDate.getTime()) ||
        calendarDate.toISOString().slice(0, 10) !== value
      )
        throw new BadRequestException('Ngày lọc đơn hàng không hợp lệ.');
      return date;
    };
    const dateFrom = parseDate(query.dateFrom);
    const dateTo = parseDate(query.dateTo, true);
    if (dateFrom && dateTo && dateFrom > dateTo)
      throw new BadRequestException(
        'Ngày bắt đầu không được sau ngày kết thúc.',
      );
    const shipmentFilters: Prisma.OrderShipmentWhereInput[] = [];
    if (query.shipmentState === 'MISSING')
      shipmentFilters.push({ externalId: null, manualTrackingCode: null });
    if (query.shipmentState === 'CREATED')
      shipmentFilters.push({
        OR: [
          { externalId: { not: null } },
          { manualTrackingCode: { not: null } },
        ],
      });
    if (shipmentStatus)
      shipmentFilters.push({
        OR: [
          { status: { equals: shipmentStatus, mode: 'insensitive' } },
          { manualStatus: { equals: shipmentStatus, mode: 'insensitive' } },
        ],
      });
    const where: Prisma.OrderWhereInput = {
      ...(status ? { status: status as any } : {}),
      ...(paymentMethod || paymentStatus
        ? {
            payment: {
              is: {
                ...(paymentMethod ? { method: paymentMethod as any } : {}),
                ...(paymentStatus ? { status: paymentStatus as any } : {}),
              },
            },
          }
        : {}),
      ...(confirmationEmailStatus
        ? {
            confirmationEmail: {
              is: { status: confirmationEmailStatus as any },
            },
          }
        : {}),
      ...(provider
        ? { shippingProvider: provider }
        : query.shippingOnly === 'true'
          ? { shippingProvider: { in: ['GHN', 'AHAMOVE', 'MANUAL'] } }
          : {}),
      ...(fulfillmentMode ? { shippingFulfillmentMode: fulfillmentMode } : {}),
      ...(shipmentFilters.length
        ? { shipment: { is: { AND: shipmentFilters } } }
        : {}),
      ...(dateFrom || dateTo
        ? {
            createdAt: {
              ...(dateFrom ? { gte: dateFrom } : {}),
              ...(dateTo ? { lte: dateTo } : {}),
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { orderCode: { contains: q, mode: 'insensitive' } },
              { receiverName: { contains: q, mode: 'insensitive' } },
              { receiverPhone: { contains: q } },
              { receiverEmail: { contains: q, mode: 'insensitive' } },
              {
                shipment: {
                  is: { externalId: { contains: q, mode: 'insensitive' } },
                },
              },
              {
                shipment: {
                  is: {
                    manualTrackingCode: { contains: q, mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const summaryWhere: Prisma.OrderWhereInput = { ...where };
    delete summaryWhere.shipment;
    if (query.shippingOnly !== 'true') delete summaryWhere.status;
    const [data, total, statusGroups, shipmentStatusGroups] = await Promise.all(
      [
        this.prisma.order.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
          include: {
            user: { select: { id: true, fullName: true, email: true } },
            payment: true,
            confirmationEmail: {
              select: { status: true, attempts: true, lastError: true },
            },
            shipment: true,
            _count: { select: { items: true } },
          },
        }),
        this.prisma.order.count({ where }),
        this.prisma.order.groupBy({
          by: ['status'],
          where: summaryWhere,
          _count: { _all: true },
        }),
        query.shippingOnly === 'true'
          ? this.prisma.orderShipment.groupBy({
              by: [
                'provider',
                'status',
                'subStatus',
                'deliveryStatus',
                'manualStatus',
              ],
              where: { order: summaryWhere },
              _count: { _all: true },
            })
          : Promise.resolve([]),
      ],
    );
    const summary = {
      PENDING: 0,
      CONFIRMED: 0,
      SHIPPING: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const group of statusGroups) summary[group.status] = group._count._all;
    const shipmentSummary = shipmentStatusGroups.map((group) => ({
      provider: group.provider,
      status: group.status,
      subStatus: group.subStatus,
      deliveryStatus: group.deliveryStatus,
      manualStatus: group.manualStatus,
      count: group._count._all,
    }));
    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        summary,
        shipmentSummary,
      },
    };
  }

  async listMine(
    userId: string,
    query: {
      page?: string;
      limit?: string;
      q?: string;
      from?: string;
      to?: string;
      status?: string;
    },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
    const q = query.q?.trim();
    const parseVietnamDate = (value?: string, endExclusive = false) => {
      if (!value) return undefined;
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
      if (!match) throw new BadRequestException('Ngày lọc không hợp lệ.');
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const calendarDate = new Date(Date.UTC(year, month - 1, day));
      if (
        calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day
      )
        throw new BadRequestException('Ngày lọc không hợp lệ.');
      if (endExclusive) calendarDate.setUTCDate(calendarDate.getUTCDate() + 1);
      return new Date(calendarDate.getTime() - 7 * 60 * 60 * 1000);
    };
    if (query.from && query.to && query.from > query.to)
      throw new BadRequestException(
        'Ngày bắt đầu không được sau ngày kết thúc.',
      );
    const createdAt = {
      gte: parseVietnamDate(query.from),
      lt: parseVietnamDate(query.to, true),
    };
    const status = [
      'PENDING',
      'CONFIRMED',
      'SHIPPING',
      'COMPLETED',
      'CANCELLED',
    ].includes(query.status ?? '')
      ? (query.status as any)
      : undefined;
    const where: Prisma.OrderWhereInput = {
      userId,
      ...(status ? { status } : {}),
      ...(createdAt.gte || createdAt.lt ? { createdAt } : {}),
      ...(q
        ? {
            OR: [
              { orderCode: { contains: q, mode: 'insensitive' } },
              {
                items: {
                  some: {
                    productSnapshot: {
                      path: ['productName'],
                      string_contains: q,
                      mode: 'insensitive',
                    },
                  },
                },
              },
              {
                items: {
                  some: {
                    productSnapshot: {
                      path: ['sku'],
                      string_contains: q,
                      mode: 'insensitive',
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const { status: _selectedStatus, ...summaryWhere } = where;
    const [data, total, statusGroups] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          payment: true,
          shipment: true,
          _count: { select: { items: true } },
          items: {
            select: {
              variant: {
                select: {
                  product: {
                    select: {
                      status: true,
                      reviews: { where: { userId }, select: { id: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({
        by: ['status'],
        where: summaryWhere,
        _count: { _all: true },
      }),
    ]);
    const statusSummary = {
      PENDING: 0,
      CONFIRMED: 0,
      SHIPPING: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const group of statusGroups)
      statusSummary[group.status] = group._count._all;
    return {
      data: data.map(({ items, ...order }) => ({
        ...order,
        ...(order.shippingFulfillmentMode === 'MANUAL_EXTERNAL'
          ? { shipment: null }
          : {}),
        hasUnreviewedReview:
          order.status === 'COMPLETED' &&
          items.some(
            ({ variant }) =>
              variant.product.status === 'PUBLISHED' &&
              variant.product.reviews.length === 0,
          ),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        statusSummary,
      },
    };
  }

  async findMineById(userId: string, id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      include: {
        payment: true,
        shipment: true,
        items: {
          orderBy: { createdAt: 'asc' },
          include: {
            variant: {
              select: {
                product: {
                  select: {
                    slug: true,
                    status: true,
                    reviews: { where: { userId }, select: { id: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    return order.shippingFulfillmentMode === 'MANUAL_EXTERNAL'
      ? { ...order, shipment: null }
      : order;
  }

  async getMineConfirmationEmailStatus(userId: string, id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      select: {
        id: true,
        receiverEmail: true,
        confirmationEmail: { select: { status: true, sentAt: true } },
      },
    });
    if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    return {
      status: order.confirmationEmail?.status ?? 'PENDING',
      sentAt: order.confirmationEmail?.sentAt ?? null,
      email: order.receiverEmail,
    };
  }

  async findAdminById(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        payment: true,
        shipment: true,
        shipmentAttempts: { orderBy: { attemptNumber: 'asc' } },
        items: {
          include: {
            inventoryReservations: true,
            variant: {
              select: {
                inventoryMode: true,
                shippingWeightGrams: true,
                shippingLengthCm: true,
                shippingWidthCm: true,
                shippingHeightCm: true,
                inventories: { select: { quantity: true, reservedQuantity: true } },
              },
            },
          },
        },
        events: {
          take: 100,
          orderBy: { createdAt: 'desc' },
          include: {
            actor: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });
    if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    const emailFailures = order.events.filter(
      (event) => event.type === 'EMAIL_FAILED',
    );
    if (!emailFailures.length) return order;
    const latestEmailFailure = emailFailures[0];
    const latestMetadata = latestEmailFailure.metadata as {
      attempt?: number;
    } | null;
    const summarizedEmailFailure = {
      ...latestEmailFailure,
      message:
        emailFailures.length > 1
          ? `Email xác nhận gặp lỗi khi gửi (${emailFailures.length} lần thử; gần nhất lần ${latestMetadata?.attempt ?? 'không rõ'}).`
          : latestEmailFailure.message,
    };
    return {
      ...order,
      events: [
        ...order.events.filter((event) => event.type !== 'EMAIL_FAILED'),
        summarizedEmailFailure,
      ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
    };
  }

  async updateStatus(id: string, adminId: string, dto: UpdateOrderStatusDto) {
    if (dto.status === 'SHIPPING') {
      const current = await this.prisma.order.findUnique({
        where: { id },
        select: { shippingProvider: true, shippingFulfillmentMode: true },
      });
      if (
        current?.shippingProvider === 'MANUAL' &&
        current.shippingFulfillmentMode !== 'MANUAL_EXTERNAL'
      )
        throw new ConflictException(
          'Đơn đang dùng phí giao hàng dự phòng. Hãy chọn GHN, Ahamove hoặc giao thủ công trước khi bắt đầu giao.',
        );
      await this.reserveOrderForShipment(id, adminId);
      if (
        current?.shippingProvider &&
        current.shippingFulfillmentMode !== 'MANUAL_EXTERNAL'
      )
        await this.createShipment(id, adminId);
    }
    if (dto.status === 'CANCELLED') {
      const current = await this.prisma.order.findUnique({
        where: { id },
        select: { status: true },
      });
      if (current?.status === 'CONFIRMED') await this.cancelCarrierShipment(id);
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM "orders" WHERE id = ${id} FOR UPDATE
      `);
      if (!locked.length)
        throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      const order = await tx.order.findUnique({
        where: { id },
        include: {
          items: { include: { inventoryReservations: true } },
          payment: true,
          shipment: true,
        },
      });
      if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      if (order.status === dto.status) return order;
      const orderAuditSnapshot = (
        status: string,
        extra: Record<string, unknown> = {},
      ) => ({
        orderCode: order.orderCode,
        status,
        paymentMethod: order.payment?.method ?? null,
        paymentStatus: order.payment?.status ?? null,
        subtotal: Number(order.subtotal),
        vatAmount: Number(order.vatAmount ?? 0),
        shippingFee: Number(order.shippingFee),
        totalAmount: Number(order.totalAmount),
        shippingProvider: order.shippingProvider ?? null,
        shippingServiceId: order.shippingServiceId ?? null,
        shipmentStatus: order.shipment?.status ?? null,
        shipmentTrackingCode: order.shipment?.externalId ?? null,
        items: order.items.map((item) => {
          const snapshot =
            item.productSnapshot &&
            typeof item.productSnapshot === 'object' &&
            !Array.isArray(item.productSnapshot)
              ? (item.productSnapshot as Prisma.JsonObject)
              : {};
          return {
            productName:
              typeof snapshot.productName === 'string'
                ? snapshot.productName
                : 'Sản phẩm',
            sku: typeof snapshot.sku === 'string' ? snapshot.sku : null,
            variantOptions: snapshot.variantOptions ?? [],
            quantity: item.quantity,
            unitPrice: Number(item.unitPrice),
            subtotal: Number(item.subtotal),
            vatRate: item.vatRate,
            vatAmount: Number(item.vatAmount),
          };
        }),
        ...extra,
      });

      if (dto.status === 'CONFIRMED') {
        if (order.status !== 'PENDING')
          throw new ConflictAppException(ErrorCode.ORDER_CANNOT_CONFIRM);
        if (order.requiresShippingConfirmation)
          throw new ConflictException(
            'Hãy xác nhận số điện thoại, địa chỉ và phí giao hàng trước khi xác nhận đơn.',
          );
        if (
          order.payment?.method === 'VNPAY' &&
          order.payment.status !== 'PAID'
        ) {
          throw new ConflictAppException(ErrorCode.ORDER_PAYMENT_UNPAID);
        }
        const pcBuildPackages = dto.pcBuildPackages?.length
          ? validatePcBuildPackages(order.items, dto.pcBuildPackages)
          : savedPcBuildPackages(order.pcBuildShippingPackages, order.shipment?.adminAddressSnapshot);
        if (pcBuildPackages.length)
          validatePcBuildPackages(order.items, pcBuildPackages);
        const updated = await tx.order.update({
          where: { id },
          data: {
            status: 'CONFIRMED',
            confirmedAt: new Date(),
            confirmedById: adminId,
            ...(pcBuildPackages.length ? { pcBuildShippingPackages: pcBuildPackages } : {}),
          },
          include: orderInclude,
        });
        await tx.orderEvent.create({
          data: {
            orderId: id,
            type: 'ORDER_STATUS_CHANGED',
            source: 'ADMIN',
            actorId: adminId,
            message: `Admin xác nhận đơn ${order.orderCode}.`,
            metadata: { from: order.status, to: 'CONFIRMED' },
          },
        });
        await tx.auditLog.create({
          data: {
            userId: adminId,
            action: 'ORDER_STATUS_UPDATED',
            resourceType: 'ORDER',
            resourceId: id,
            before: orderAuditSnapshot(order.status),
            after: orderAuditSnapshot('CONFIRMED'),
          },
        });
        return updated;
      }
      if (dto.status === 'SHIPPING') {
        if (order.status !== 'CONFIRMED')
          throw new ConflictAppException(ErrorCode.ORDER_CANNOT_SHIP);
        const updated = await tx.order.update({
          where: { id },
          data: { status: 'SHIPPING' },
          include: orderInclude,
        });
        await tx.orderEvent.create({
          data: {
            orderId: id,
            type: 'ORDER_STATUS_CHANGED',
            source: 'ADMIN',
            actorId: adminId,
            message: `Admin chuyển đơn ${order.orderCode} sang đang giao.`,
            metadata: { from: order.status, to: 'SHIPPING' },
          },
        });
        await tx.auditLog.create({
          data: {
            userId: adminId,
            action: 'ORDER_STATUS_UPDATED',
            resourceType: 'ORDER',
            resourceId: id,
            before: orderAuditSnapshot(order.status),
            after: orderAuditSnapshot('SHIPPING'),
          },
        });
        return updated;
      }
      if (dto.status === 'COMPLETED') {
        if (order.status !== 'SHIPPING')
          throw new ConflictAppException(ErrorCode.ORDER_CANNOT_COMPLETE);
        if (
          order.shippingFulfillmentMode === 'MANUAL_EXTERNAL' &&
          order.shipment?.manualStatus !== 'DELIVERED'
        ) {
          throw new ConflictException(
            'Chỉ hoàn tất đơn giao ngoài hệ thống khi trạng thái giao đã là Đã giao.',
          );
        }
        if (
          order.shipment?.provider === 'AHAMOVE' &&
          (order.shipment.status !== 'COMPLETED' ||
            order.shipment.deliveryStatus !== 'COMPLETED' ||
            ['IN_RETURN', 'RETURNED'].includes(order.shipment.subStatus ?? ''))
        ) {
          throw new ConflictException(
            'Chỉ hoàn tất đơn Ahamove khi điểm giao xác nhận COMPLETED và không ở trạng thái hoàn hàng.',
          );
        }
        for (const item of order.items) {
          for (const reservation of item.inventoryReservations) {
            if (reservation.releasedAt || reservation.consumedAt) continue;
            const before = await tx.inventory.findUniqueOrThrow({
              where: {
                variantId_warehouseId: {
                  variantId: reservation.variantId,
                  warehouseId: reservation.warehouseId,
                },
              },
            });
            const changed = await tx.inventory.updateMany({
              where: {
                variantId: reservation.variantId,
                warehouseId: reservation.warehouseId,
                quantity: { gte: reservation.quantity },
                reservedQuantity: { gte: reservation.quantity },
              },
              data: {
                quantity: { decrement: reservation.quantity },
                reservedQuantity: { decrement: reservation.quantity },
              },
            });
            if (changed.count !== 1)
              throw new ConflictAppException(ErrorCode.DB_CONFLICT);
            await tx.stockMovement.create({
              data: {
                type: 'SALE',
                quantity: reservation.quantity,
                referenceType: 'ORDER',
                referenceId: order.id,
                note: `Xuất kho hoàn tất đơn ${order.orderCode}`,
                variantId: reservation.variantId,
                warehouseId: reservation.warehouseId,
                createdById: adminId,
                quantityBefore: before.quantity,
                quantityAfter: before.quantity - reservation.quantity,
                reservedBefore: before.reservedQuantity,
                reservedAfter: before.reservedQuantity - reservation.quantity,
              },
            });
            await tx.orderInventoryReservation.update({
              where: { id: reservation.id },
              data: { consumedAt: new Date() },
            });
          }
        }
        if (order.payment?.method === 'COD') {
          await tx.payment.update({
            where: { orderId: id },
            data: { status: 'PAID', paidAt: new Date() },
          });
        }
        if (order.payment?.method === 'COD')
          await tx.orderEvent.create({
            data: {
              orderId: id,
              type: 'PAYMENT_STATUS_CHANGED',
              source: 'SYSTEM',
              message: 'Thanh toán COD được ghi nhận khi đơn hoàn tất.',
              metadata: {
                from: order.payment.status,
                to: 'PAID',
                method: 'COD',
              },
            },
          });
        const updated = await tx.order.update({
          where: { id },
          data: {
            status: 'COMPLETED',
            completedAt: new Date(),
            completedById: adminId,
          },
          include: orderInclude,
        });
        await tx.orderEvent.create({
          data: {
            orderId: id,
            type: 'ORDER_STATUS_CHANGED',
            source: 'ADMIN',
            actorId: adminId,
            message: `Admin hoàn tất đơn ${order.orderCode}.`,
            metadata: { from: order.status, to: 'COMPLETED' },
          },
        });
        await tx.auditLog.create({
          data: {
            userId: adminId,
            action: 'ORDER_STATUS_UPDATED',
            resourceType: 'ORDER',
            resourceId: id,
            before: orderAuditSnapshot(order.status),
            after: orderAuditSnapshot('COMPLETED', {
              paymentStatus:
                order.payment?.method === 'COD'
                  ? 'PAID'
                  : (order.payment?.status ?? null),
              inventoryAction: {
                type: 'SALE',
                quantity: order.items.reduce(
                  (sum, item) =>
                    sum +
                    item.inventoryReservations
                      .filter(
                        (reservation) =>
                          !reservation.releasedAt && !reservation.consumedAt,
                      )
                      .reduce(
                        (reservationSum, reservation) =>
                          reservationSum + reservation.quantity,
                        0,
                      ),
                  0,
                ),
                description: 'Đã xuất kho theo số lượng giữ cho đơn hoàn tất',
              },
            }),
          },
        });
        if (!order.userId)
          await this.confirmations.enqueueGuestProductReviewEmail(
            tx,
            order.id,
            order.receiverEmail,
          );
        return updated;
      }

      if (dto.status === 'CANCELLED') {
        const returnedAhamove =
          order.status === 'SHIPPING' &&
          order.shipment?.provider === 'AHAMOVE' &&
          order.shipment.subStatus === 'RETURNED' &&
          order.shipment.deliveryStatus === 'FAILED';
        const autoCancelledAhamove =
          order.status === 'SHIPPING' &&
          order.shipment?.provider === 'AHAMOVE' &&
          isAhamoveAutoCancelledWithoutDriver(
            order.shipment.status,
            order.shipment.cancelComment,
          );
        if (
          !['PENDING', 'CONFIRMED'].includes(order.status) &&
          !returnedAhamove &&
          !autoCancelledAhamove
        ) {
          throw new ConflictAppException(ErrorCode.ORDER_CANNOT_CANCEL);
        }
        if (
          order.payment?.method === 'VNPAY' &&
          order.payment.status === 'PAID'
        ) {
          throw new ConflictAppException(ErrorCode.ORDER_REFUND_REQUIRED);
        }
        const now = new Date();
        for (const item of order.items) {
          for (const reservation of item.inventoryReservations) {
            if (reservation.releasedAt || reservation.consumedAt) continue;
            const before = await tx.inventory.findUniqueOrThrow({
              where: {
                variantId_warehouseId: {
                  variantId: reservation.variantId,
                  warehouseId: reservation.warehouseId,
                },
              },
            });
            const changed = await tx.inventory.updateMany({
              where: {
                variantId: reservation.variantId,
                warehouseId: reservation.warehouseId,
                reservedQuantity: { gte: reservation.quantity },
              },
              data: { reservedQuantity: { decrement: reservation.quantity } },
            });
            if (changed.count !== 1)
              throw new ConflictAppException(ErrorCode.DB_CONFLICT);
            await tx.stockMovement.create({
              data: {
                type: 'RELEASE',
                quantity: reservation.quantity,
                referenceType: 'ORDER',
                referenceId: order.id,
                note: `Hoàn giữ kho do hủy đơn ${order.orderCode}${dto.cancelNote ? `: ${dto.cancelNote.trim()}` : ''}`,
                variantId: reservation.variantId,
                warehouseId: reservation.warehouseId,
                createdById: adminId,
                quantityBefore: before.quantity,
                quantityAfter: before.quantity,
                reservedBefore: before.reservedQuantity,
                reservedAfter: before.reservedQuantity - reservation.quantity,
              },
            });
            await tx.orderInventoryReservation.update({
              where: { id: reservation.id },
              data: { releasedAt: now },
            });
          }
        }
        const updated = await tx.order.update({
          where: { id },
          data: {
            status: 'CANCELLED',
            cancelledAt: now,
            cancelledById: adminId,
            cancelReason: 'ADMIN_CANCELLED',
            cancelNote: dto.cancelNote?.trim() || null,
          },
          include: orderInclude,
        });
        await releaseCouponUsage(tx, id);
        await tx.orderEvent.create({
          data: {
            orderId: id,
            type: 'ORDER_STATUS_CHANGED',
            source: 'ADMIN',
            actorId: adminId,
            message: `Admin hủy đơn ${order.orderCode}${dto.cancelNote?.trim() ? `: ${dto.cancelNote.trim()}` : '.'}`,
            metadata: {
              from: order.status,
              to: 'CANCELLED',
              reason: dto.cancelNote?.trim() ?? null,
            },
          },
        });
        const activeReservations = order.items.flatMap((item) => {
          const snapshot =
            item.productSnapshot &&
            typeof item.productSnapshot === 'object' &&
            !Array.isArray(item.productSnapshot)
              ? (item.productSnapshot as Prisma.JsonObject)
              : {};
          return item.inventoryReservations
            .filter(
              (reservation) =>
                !reservation.releasedAt && !reservation.consumedAt,
            )
            .map((reservation) => ({
              productName:
                typeof snapshot.productName === 'string'
                  ? snapshot.productName
                  : 'Sản phẩm',
              sku: typeof snapshot.sku === 'string' ? snapshot.sku : null,
              quantity: reservation.quantity,
            }));
        });
        await tx.auditLog.create({
          data: {
            userId: adminId,
            action: 'ORDER_CANCELLED',
            resourceType: 'ORDER',
            resourceId: id,
            before: orderAuditSnapshot(order.status, {
              inventoryReservations: activeReservations,
            }),
            after: orderAuditSnapshot('CANCELLED', {
              reason: dto.cancelNote?.trim() || null,
              inventoryAction: {
                type: 'RELEASE',
                quantity: activeReservations.reduce(
                  (sum, reservation) => sum + reservation.quantity,
                  0,
                ),
                description: 'Đã giải phóng số hàng giữ cho đơn',
              },
            }),
          },
        });
        await this.confirmations.enqueueCancellation(
          tx,
          order.id,
          order.receiverEmail,
        );
        return updated;
      }
      throw new ConflictAppException(ErrorCode.ORDER_INVALID_STATUS);
    });
    if (dto.status === 'CANCELLED' && updated.status === 'CANCELLED') {
      void this.confirmations
        .dispatchCancellationEmail(id)
        .catch((error: unknown) =>
          this.logger.error(
            `Cannot dispatch order cancellation email for ${id}`,
            error instanceof Error ? error.stack : undefined,
          ),
        );
    }
    if (dto.status === 'COMPLETED' && updated.status === 'COMPLETED') {
      void this.confirmations
        .dispatchGuestProductReviewEmail(id)
        .catch((error: unknown) =>
          this.logger.error(
            `Cannot dispatch guest product review email for ${id}`,
            error instanceof Error ? error.stack : undefined,
          ),
        );
    }
    return updated;
  }

  async assignManualShippingProvider(
    orderId: string,
    adminId: string,
    provider: 'GHN' | 'AHAMOVE',
    serviceId?: string,
    quotedShippingFee?: number,
  ) {
    const environment =
      provider === 'GHN'
        ? (await this.logistics.adminSettings()).ghn.environment
        : (await this.ahamove.adminSettings()).environment;
    if (
      provider === 'GHN' &&
      !(await this.logistics.adminSettings()).ghn.readyForRates
    )
      throw new BadRequestException(
        'GHN chưa sẵn sàng tạo vận đơn. Kiểm tra cấu hình và địa chỉ lấy hàng.',
      );
    if (
      provider === 'AHAMOVE' &&
      !(await this.ahamove.adminSettings()).readyForBooking
    )
      throw new BadRequestException(
        'Ahamove chưa sẵn sàng tạo vận đơn. Kiểm tra cấu hình điểm lấy hàng.',
      );
    const ahamoveService =
      provider === 'AHAMOVE'
        ? (await this.ahamove.services()).find(
            (service) => service.id === serviceId,
          )
        : null;
    if (provider === 'AHAMOVE' && !ahamoveService)
      throw new BadRequestException(
        'Hãy chọn một dịch vụ Ahamove đang khả dụng.',
      );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
      );
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { payment: true, shipment: true },
      });
      if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      if (
        order.status !== 'CONFIRMED' ||
        !order.shippingProvider ||
        order.shipment?.externalId
      )
        throw new ConflictException(
          'Chỉ có thể gán hãng cho đơn đã xác nhận đang chờ xử lý vận chuyển thủ công.',
        );
      const snapshot =
        order.shipment?.adminAddressSnapshot &&
        typeof order.shipment.adminAddressSnapshot === 'object' &&
        !Array.isArray(order.shipment.adminAddressSnapshot)
          ? (order.shipment.adminAddressSnapshot as Record<string, unknown>)
          : null;
      const latitude =
        typeof snapshot?.latitude === 'number'
          ? snapshot.latitude
          : order.shippingLatitude;
      const longitude =
        typeof snapshot?.longitude === 'number'
          ? snapshot.longitude
          : order.shippingLongitude;
      if (provider === 'AHAMOVE' && (latitude == null || longitude == null))
        throw new BadRequestException(
          'Đơn thiếu tọa độ VietMap nên chưa thể tạo chuyến Ahamove. Hãy chọn GHN.',
        );
      if (
        provider === 'AHAMOVE' &&
        order.payment?.method === 'COD' &&
        ahamoveService?.codLimit != null &&
        Number(order.totalAmount) > ahamoveService.codLimit
      )
        throw new BadRequestException(
          'Tổng tiền COD vượt giới hạn dịch vụ Ahamove đã chọn. Hãy chọn dịch vụ khác hoặc GHN.',
        );
      const shipmentId = order.shipment?.id;
      if (!shipmentId)
        throw new ConflictException(
          'Không tìm thấy thông tin phí giao hàng của đơn.',
        );
      await tx.order.update({
        where: { id: orderId },
        data: {
          shippingProvider: provider,
          shippingEnvironment: environment,
          shippingServiceId: provider === 'AHAMOVE' ? serviceId : null,
          shippingFulfillmentMode: 'INTEGRATED',
        },
      });
      await tx.orderShipment.update({
        where: { id: shipmentId },
        data: {
          provider,
          environment,
          status: 'NOT_CREATED',
          serviceId: provider === 'AHAMOVE' ? serviceId : null,
          shippingFee: null,
          lastError: null,
        },
      });
      await this.writeShipmentFeeFields(tx, 'order_shipments', shipmentId, { quotedFee: quotedShippingFee ?? null });
      await tx.orderEvent.create({
        data: {
          orderId,
          type: 'MANUAL_SHIPPING_ASSIGNED',
          source: 'ADMIN',
          actorId: adminId,
          message: `Admin chọn ${provider === 'GHN' ? 'GHN' : 'Ahamove'} cho đơn chưa tạo vận đơn.`,
          metadata: { previousProvider: order.shippingProvider, provider, environment },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'ORDER_SHIPPING_PROVIDER_ASSIGNED',
          resourceType: 'ORDER',
          resourceId: orderId,
          before: {
            provider: order.shippingProvider,
            serviceId: order.shippingServiceId,
            environment: order.shippingEnvironment,
            customerShippingFee: Number(order.shippingFee),
          },
          after: {
            provider,
            serviceId: provider === 'AHAMOVE' ? serviceId : null,
            environment,
            quotedShippingFee: quotedShippingFee ?? null,
            customerShippingFee: Number(order.shippingFee),
          },
        },
      });
      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude,
      });
    });
  }

  async updateShippingItemDimensions(
    orderId: string,
    adminId: string,
    dto: UpdateOrderItemShippingDimensionsDto,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`);
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { shipment: true } });
      if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      if (!((order.status === 'PENDING' && order.requiresShippingConfirmation) || (order.status === 'CONFIRMED' && !order.shipment?.externalId)))
        throw new ConflictException('Chỉ có thể bổ sung thông số khi đơn chưa tạo vận đơn.');
      const item = await tx.orderItem.findFirst({ where: { id: dto.itemId, orderId }, include: { variant: true } });
      if (!item) throw new BadRequestException('Không tìm thấy sản phẩm trong đơn hàng.');
      if (pcBuildIdForItem(item)) throw new BadRequestException('Thông số kiện PC được nhập riêng theo bộ PC.');

      const dimensions = {
        shippingWeightGrams: dto.weightGrams,
        shippingLengthCm: dto.lengthCm,
        shippingWidthCm: dto.widthCm,
        shippingHeightCm: dto.heightCm,
      };
      const snapshot = item.productSnapshot && typeof item.productSnapshot === 'object' && !Array.isArray(item.productSnapshot)
        ? item.productSnapshot
        : {};
      await tx.productVariant.update({ where: { id: item.variantId }, data: dimensions });
      await tx.orderItem.update({ where: { id: item.id }, data: { productSnapshot: { ...snapshot, ...dimensions } } });
      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'ORDER_SHIPPING_ITEM_DIMENSIONS_UPDATED',
          resourceType: 'ORDER',
          resourceId: orderId,
          before: {
            itemId: item.id,
            shippingWeightGrams: item.variant.shippingWeightGrams,
            shippingLengthCm: item.variant.shippingLengthCm,
            shippingWidthCm: item.variant.shippingWidthCm,
            shippingHeightCm: item.variant.shippingHeightCm,
          },
          after: { itemId: item.id, ...dimensions },
        },
      });
    });
    return this.findAdminById(orderId);
  }

  async updatePcBuildShippingPackages(
    orderId: string,
    adminId: string,
    dto: UpdatePcBuildShippingPackagesDto,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`);
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, shipment: true },
      });
      if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      if (
        !((order.status === 'PENDING' && order.requiresShippingConfirmation) ||
          (order.status === 'CONFIRMED' && !order.shipment?.externalId))
      )
        throw new ConflictException('Chỉ có thể sửa thông số kiện PC trước khi tạo vận đơn.');

      const pcBuildPackages = validatePcBuildPackages(order.items, dto.pcBuildPackages);
      const previousPackages = savedPcBuildPackages(
        order.pcBuildShippingPackages,
        order.shipment?.adminAddressSnapshot,
      );
      const normalize = (packages: PcBuildPackage[]) =>
        [...packages].sort((a, b) => a.pcBuildId.localeCompare(b.pcBuildId));
      const changed =
        JSON.stringify(normalize(previousPackages)) !==
        JSON.stringify(normalize(pcBuildPackages));
      const resetCarrier =
        changed &&
        order.status === 'CONFIRMED' &&
        ['GHN', 'AHAMOVE'].includes(order.shippingProvider ?? '');

      await tx.order.update({
        where: { id: orderId },
        data: {
          pcBuildShippingPackages: pcBuildPackages,
          ...(resetCarrier
            ? {
                shippingProvider: 'MANUAL',
                shippingServiceId: null,
                shippingEnvironment: 'MANUAL',
                shippingFulfillmentMode: 'PENDING_PROVIDER',
              }
            : {}),
        },
      });
      if (resetCarrier && order.shipment) {
        await tx.orderShipment.update({
          where: { id: order.shipment.id },
          data: {
            provider: 'MANUAL',
            environment: 'MANUAL',
            serviceId: null,
            status: 'NOT_CREATED',
            shippingFee: null,
            lastError: null,
          },
        });
        await this.writeShipmentFeeFields(tx, 'order_shipments', order.shipment.id, { quotedFee: null });
      }
      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'ORDER_PC_BUILD_SHIPPING_PACKAGES_UPDATED',
          resourceType: 'ORDER',
          resourceId: orderId,
          before: { pcBuildPackages: previousPackages, shippingProvider: order.shippingProvider },
          after: {
            pcBuildPackages,
            shippingProvider: resetCarrier ? 'MANUAL' : order.shippingProvider,
          },
        },
      });
    });
    return this.findAdminById(orderId);
  }

  async updateManualShippingAddress(
    orderId: string,
    adminId: string,
    dto: UpdateManualShippingAddressDto,
  ) {
    const address = await this.logistics.resolveCheckoutAddress(
      dto.provinceCode,
      dto.wardCode,
      dto.addressFormat,
      dto.districtCode,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
      );
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true, shipment: true },
      });
      if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      if (
        order.status !== 'CONFIRMED' ||
        !['MANUAL', 'GHN', 'AHAMOVE'].includes(order.shippingProvider ?? '') ||
        !['PENDING_PROVIDER', 'INTEGRATED'].includes(order.shippingFulfillmentMode ?? '') ||
        order.shipment?.externalId
      )
        throw new ConflictException(
          'Chỉ có thể sửa thông tin vận chuyển khi đơn đã xác nhận và chưa tạo vận đơn.',
        );

      const previousSnapshot =
        order.shipment?.adminAddressSnapshot &&
        typeof order.shipment.adminAddressSnapshot === 'object' &&
        !Array.isArray(order.shipment.adminAddressSnapshot)
          ? (order.shipment.adminAddressSnapshot as Record<string, unknown>)
          : null;
      const previous = previousSnapshot ?? {
        receiverName: order.receiverName,
        receiverPhone: order.receiverPhone,
        addressFormat: order.shippingAddressFormat,
        provinceCode: order.shippingProvinceCode,
        provinceName: order.shippingProvince,
        districtCode: order.shippingDistrictCode,
        districtName: order.shippingDistrict,
        wardCode: order.shippingWardCode,
        wardName: order.shippingWard,
        addressDetail: order.shippingAddressDetail,
        latitude: order.shippingLatitude,
        longitude: order.shippingLongitude,
      };
      const locationChanged =
        previous.addressFormat !== address.addressFormat ||
        previous.provinceCode !== address.provinceCode ||
        previous.districtCode !== address.districtCode ||
        previous.wardCode !== address.wardCode ||
        previous.addressDetail !== dto.addressDetail.trim();
      const latitude =
        dto.latitude === undefined
          ? locationChanged
            ? null
            : typeof previous.latitude === 'number'
              ? previous.latitude
              : null
          : dto.latitude;
      const longitude =
        dto.longitude === undefined
          ? locationChanged
            ? null
            : typeof previous.longitude === 'number'
              ? previous.longitude
              : null
          : dto.longitude;
      const shippingAddress = [
        dto.addressDetail.trim(),
        address.wardName,
        address.districtName,
        address.provinceName,
      ]
        .filter(Boolean)
        .join(', ');
      const nextSnapshot = {
        receiverName: dto.receiverName.trim(),
        receiverPhone: dto.receiverPhone.trim(),
        addressFormat: address.addressFormat,
        provinceCode: address.provinceCode,
        provinceName: address.provinceName,
        districtCode: address.districtCode,
        districtName: address.districtName,
        wardCode: address.wardCode,
        wardName: address.wardName,
        addressDetail: dto.addressDetail.trim(),
        fullAddress: shippingAddress,
        latitude,
        longitude,
      };
      await tx.orderShipment.update({
        where: { id: order.shipment!.id },
        data: { adminAddressSnapshot: nextSnapshot },
      });
      if (dto.pcBuildPackages)
        await tx.order.update({
          where: { id: orderId },
          data: { pcBuildShippingPackages: validatePcBuildPackages(order.items, dto.pcBuildPackages) },
        });
      const before = {
        ...previous,
        receiverPhone: String(previous.receiverPhone ?? '').replace(
          /\d(?=\d{4})/g,
          '•',
        ),
      };
      const after = {
        ...nextSnapshot,
        receiverPhone: nextSnapshot.receiverPhone.replace(/\d(?=\d{4})/g, '•'),
      };
      await tx.orderEvent.create({
        data: {
          orderId,
          type: 'MANUAL_SHIPPING_ADDRESS_UPDATED',
          source: 'ADMIN',
          actorId: adminId,
          message: `Admin cập nhật thông tin giao hàng cho đơn ${order.orderCode}; phí và tổng tiền đơn không thay đổi.`,
          metadata: { before, after },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'ORDER_SHIPPING_ADDRESS_UPDATED',
          resourceType: 'ORDER',
          resourceId: orderId,
          before,
          after,
        },
      });
      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude,
      });
    });
  }

  async createManualShipment(
    orderId: string,
    adminId: string,
    dto: CreateManualShipmentDto,
  ) {
    await this.reserveOrderForShipment(orderId, adminId);
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
        );
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { shipment: true, payment: true },
        });
        if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
        if (!['CONFIRMED', 'SHIPPING'].includes(order.status))
          throw new ConflictException(
            'Chỉ bắt đầu giao thủ công cho đơn đã xác nhận.',
          );

        const current = order.shipment;
        const manualTerminal = ['DELIVERED', 'FAILED', 'CANCELLED'].includes(
          current?.manualStatus ?? '',
        );
        const carrierTerminal =
          ['ERROR', 'CANCELLED', 'CANCELED', 'DELIVERY_FAIL'].includes(
            current?.status ?? '',
          ) ||
          (current?.provider === 'AHAMOVE' &&
            current.subStatus === 'RETURNED' &&
            current.deliveryStatus === 'FAILED');
        const placeholder =
          current?.provider === 'MANUAL' &&
          order.shippingFulfillmentMode === 'PENDING_PROVIDER' &&
          current.status === 'AWAITING_ADMIN';
        if (
          current &&
          ['CREATING', 'REDELIVERY_CREATING'].includes(current.status)
        )
          throw new ConflictException(
            'Đơn vị vận chuyển đang xử lý lần giao hiện tại.',
          );
        if (current?.externalId && !carrierTerminal)
          throw new ConflictException(
            'Chỉ có thể chuyển sang giao thủ công sau khi vận đơn tích hợp thất bại, bị hủy hoặc hoàn hàng.',
          );
        if (
          order.shippingFulfillmentMode === 'MANUAL_EXTERNAL' &&
          !manualTerminal
        )
          throw new ConflictException(
            'Lần giao thủ công hiện tại chưa kết thúc.',
          );

        const archiveCurrent = Boolean(
          current &&
          !placeholder &&
          (current.externalId ||
            current.status === 'ERROR' ||
            current.status === 'CANCELLED' ||
            manualTerminal ||
            carrierTerminal),
        );
        if (archiveCurrent) await this.archiveShipmentAttempt(tx, current!);
        const attemptNumber =
          (current?.attemptNumber ?? 0) + (archiveCurrent ? 1 : 0);
        const internalTrackingCode = `${order.orderCode}-MANUAL-${attemptNumber}`;
        const shipmentData = {
          provider: 'MANUAL',
          serviceId: null,
          environment: 'MANUAL',
          status: 'AWAITING_ADMIN',
          subStatus: null,
          deliveryStatus: null,
          deliveryFailureComment: null,
          deliveryFailedAt: null,
          cancelByUser: null,
          cancelComment: null,
          externalId: null,
          trackingUrl: null,
          shippingFee: null,
          providerName: dto.providerName,
          manualNote: dto.note ?? null,
          attemptNumber,
          manualStatus: dto.status ?? 'CREATED',
          manualTrackingCode: dto.trackingCode ?? null,
          manualTrackingUrl: dto.trackingUrl ?? null,
          manualShippingFee: dto.shippingFee ?? null,
          lastError: null,
          lastSyncedAt: new Date(),
        };
        let savedShipmentId: string;
        if (current) {
          await tx.orderShipment.update({
            where: { id: current.id },
            data: shipmentData,
          });
          savedShipmentId = current.id;
        } else {
          const createdShipment = await tx.orderShipment.create({ data: { ...shipmentData, orderId } });
          savedShipmentId = createdShipment.id;
        }
        await this.writeShipmentFeeFields(tx, 'order_shipments', savedShipmentId, { quotedFee: null });
        const updated = await tx.order.update({
          where: { id: orderId },
          data: {
            shippingProvider: 'MANUAL',
            shippingServiceId: null,
            shippingEnvironment: 'MANUAL',
            shippingFulfillmentMode: 'MANUAL_EXTERNAL',
            ...(order.status === 'CONFIRMED' ? { status: 'SHIPPING' } : {}),
          },
        });
        if (order.status === 'CONFIRMED')
          await tx.orderEvent.create({
            data: {
              orderId,
              type: 'ORDER_STATUS_CHANGED',
              source: 'ADMIN',
              actorId: adminId,
              message: `Admin bắt đầu giao thủ công đơn ${order.orderCode}.`,
              metadata: { from: 'CONFIRMED', to: 'SHIPPING' },
            },
          });
        await tx.orderEvent.create({
          data: {
            orderId,
            type: 'MANUAL_SHIPMENT_CREATED',
            source: 'ADMIN',
            actorId: adminId,
            message: `Admin chọn giao ngoài hệ thống qua ${dto.providerName}; mã nội bộ ${internalTrackingCode}; phí khách trả giữ nguyên${dto.trackingCode ? ` · mã hãng ${dto.trackingCode}` : ''}.`,
            metadata: {
              providerName: dto.providerName,
              trackingCode: dto.trackingCode ?? null,
              trackingUrl: dto.trackingUrl ?? null,
              internalTrackingCode,
              manualShippingFee: dto.shippingFee ?? null,
              status: dto.status ?? 'CREATED',
              attemptNumber,
            },
          },
        });
        await tx.auditLog.create({
          data: {
            userId: adminId,
            action: 'ORDER_MANUAL_SHIPMENT_CREATED',
            resourceType: 'ORDER',
            resourceId: orderId,
            before: {
              status: order.status,
              provider: current?.provider ?? null,
              shipmentStatus: current?.status ?? null,
              trackingCode: current?.externalId ?? null,
              fulfillmentMode: order.shippingFulfillmentMode,
            },
            after: {
              status: updated.status,
              provider: 'MANUAL',
              providerName: dto.providerName,
              trackingCode: dto.trackingCode ?? null,
              trackingUrl: dto.trackingUrl ?? null,
              internalTrackingCode,
              manualShippingFee: dto.shippingFee ?? null,
              manualStatus: dto.status ?? 'CREATED',
              customerShippingFee: Number(order.shippingFee),
              fulfillmentMode: 'MANUAL_EXTERNAL',
              attemptNumber,
            },
          },
        });
        return tx.order.findUniqueOrThrow({
          where: { id: orderId },
          include: orderInclude,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async updateManualShipment(
    orderId: string,
    adminId: string,
    dto: UpdateManualShipmentDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
      );
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { shipment: true },
      });
      const shipment = order?.shipment;
      if (
        !order ||
        order.shippingFulfillmentMode !== 'MANUAL_EXTERNAL' ||
        shipment?.provider !== 'MANUAL'
      )
        throw new ConflictException(
          'Đơn này không có vận chuyển thủ công để cập nhật.',
        );
      const previousStatus = shipment.manualStatus ?? 'CREATED';
      if (dto.status && dto.status !== previousStatus) {
        const allowed: Record<string, string[]> = {
          CREATED: ['IN_TRANSIT', 'FAILED', 'CANCELLED'],
          IN_TRANSIT: ['DELIVERED', 'FAILED', 'CANCELLED'],
        };
        if (!allowed[previousStatus]?.includes(dto.status))
          throw new ConflictException(
            'Trạng thái giao thủ công không thể chuyển theo hướng này.',
          );
      }
      await tx.orderShipment.update({
        where: { id: shipment.id },
        data: {
          ...(dto.status ? { manualStatus: dto.status } : {}),
          ...(dto.providerName !== undefined
            ? { providerName: dto.providerName }
            : {}),
          ...(dto.trackingCode !== undefined
            ? { manualTrackingCode: dto.trackingCode }
            : {}),
          ...(dto.trackingUrl !== undefined
            ? { manualTrackingUrl: dto.trackingUrl }
            : {}),
          ...(dto.shippingFee !== undefined
            ? { manualShippingFee: dto.shippingFee }
            : {}),
          ...(dto.note !== undefined ? { manualNote: dto.note } : {}),
          lastSyncedAt: new Date(),
        },
      });
      const message =
        dto.status && dto.status !== previousStatus
          ? `Admin cập nhật trạng thái giao ngoài hệ thống: ${previousStatus} → ${dto.status}.`
          : 'Admin cập nhật thông tin giao ngoài hệ thống.';
      await tx.orderEvent.create({
        data: {
          orderId,
          type: 'MANUAL_SHIPMENT_UPDATED',
          source: 'ADMIN',
          actorId: adminId,
          message,
          metadata: {
            before: {
              providerName: shipment.providerName,
              trackingCode: shipment.manualTrackingCode,
              trackingUrl: shipment.manualTrackingUrl,
              shippingFee: shipment.manualShippingFee,
              status: previousStatus,
            },
            after: {
              providerName: dto.providerName ?? shipment.providerName,
              trackingCode: dto.trackingCode ?? shipment.manualTrackingCode,
              trackingUrl: dto.trackingUrl ?? shipment.manualTrackingUrl,
              shippingFee: dto.shippingFee ?? shipment.manualShippingFee,
              status: dto.status ?? previousStatus,
            },
          },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'ORDER_MANUAL_SHIPMENT_UPDATED',
          resourceType: 'ORDER',
          resourceId: orderId,
          before: {
            providerName: shipment.providerName,
            trackingCode: shipment.manualTrackingCode,
            trackingUrl: shipment.manualTrackingUrl,
            shippingFee: shipment.manualShippingFee,
            status: previousStatus,
          },
          after: {
            providerName: dto.providerName ?? shipment.providerName,
            trackingCode: dto.trackingCode ?? shipment.manualTrackingCode,
            trackingUrl: dto.trackingUrl ?? shipment.manualTrackingUrl,
            shippingFee: dto.shippingFee ?? shipment.manualShippingFee,
            status: dto.status ?? previousStatus,
          },
        },
      });
      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude,
      });
    });
  }

  async quoteShippingConfirmation(
    orderId: string,
    dto: QuoteShippingConfirmationDto,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: shippingItemsInclude, payment: true, shipment: true },
    });
    if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    if (
      order.status !== 'PENDING' ||
      !order.requiresShippingConfirmation ||
      order.payment?.method !== 'COD'
    )
      throw new ConflictException(
        'Đơn này không còn chờ xác nhận phí giao hàng.',
      );
    return this.quoteShippingConfirmationForOrder(order, dto);
  }

  async quoteShippingConfirmationOptions(
    orderId: string,
    dto: QuoteShippingOptionsDto,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: shippingItemsInclude, payment: true, shipment: true },
    });
    if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    const isCallRequest =
      order.status === 'PENDING' &&
      order.requiresShippingConfirmation &&
      order.payment?.method === 'COD';
    const isManualCarrierSelection =
      order.status === 'CONFIRMED' &&
      ['PENDING_PROVIDER', 'INTEGRATED'].includes(order.shippingFulfillmentMode) &&
      !order.shipment?.externalId;
    if (!isCallRequest && !isManualCarrierSelection)
      throw new ConflictException(
        'Đơn này không còn chờ xác nhận phí giao hàng.',
      );

    const options: Array<{
      provider: 'GHN' | 'AHAMOVE';
      serviceId: string | null;
      name: string;
      fee: number;
      expectedDeliveryTime: string | null;
      environment: string;
    }> = [];
    const unavailable: string[] = [];
    try {
      const quote = await this.quoteShippingConfirmationForOrder(order, {
        ...dto,
        shippingProvider: 'GHN',
      });
      options.push({ ...quote, name: 'Giao Hàng Nhanh' });
    } catch (error) {
      unavailable.push(
        error instanceof Error
          ? `GHN: ${error.message}`
          : 'GHN chưa báo được phí.',
      );
    }

    try {
      const settings = await this.ahamove.adminSettings();
      if (!settings.readyForBooking)
        throw new BadRequestException('Ahamove chưa sẵn sàng báo phí.');
      const services = await this.ahamove.services();
      const supportedServices = services.filter((service) =>
        isSupportedAhamoveService(service.name),
      );
      if (!supportedServices.length)
        throw new BadRequestException(
          'Ahamove không có dịch vụ Siêu tốc, Nhanh hoặc Xe tải 320kg khả dụng cho tuyến giao này.',
        );
      const serviceIds = new Set(
        supportedServices.map((service) => service.id),
      );
      const quotes = await Promise.all(
        supportedServices.map(async (service) => {
          try {
            const quote = await this.quoteShippingConfirmationForOrder(
              order,
              {
                ...dto,
                shippingProvider: 'AHAMOVE',
                shippingServiceId: service.id,
              },
              serviceIds,
            );
            const codAmount =
              order.payment?.method !== 'COD'
                ? 0
                : isCallRequest
                  ? Number(order.subtotal) -
                    Number(order.discountAmount ?? 0) +
                    Number(order.vatAmount ?? 0) +
                    quote.fee
                  : Number(order.totalAmount);
            if (service.codLimit != null && codAmount > service.codLimit)
              throw new BadRequestException(
                `COD vượt giới hạn ${service.codLimit.toLocaleString('vi-VN')}₫ của dịch vụ này.`,
              );
            return { ...quote, name: service.name };
          } catch (error) {
            unavailable.push(
              `Ahamove ${service.name}: ${error instanceof Error ? error.message : 'chưa báo được phí.'}`,
            );
            return null;
          }
        }),
      );
      options.push(
        ...quotes.filter(
          (quote): quote is NonNullable<typeof quote> => quote !== null,
        ),
      );
    } catch (error) {
      unavailable.push(
        error instanceof Error
          ? `Ahamove: ${error.message}`
          : 'Ahamove chưa báo được phí.',
      );
    }
    return { options, unavailable };
  }

  private async quoteShippingConfirmationForOrder(
    order: {
      subtotal: unknown;
      vatAmount: unknown;
      discountAmount: unknown;
      totalAmount: unknown;
      requiresShippingConfirmation: boolean;
      receiverName: string;
      items: Array<{
        quantity: number;
        unitPrice: unknown;
        productSnapshot: Prisma.JsonValue;
        variant?: {
          shippingWeightGrams: number | null;
          shippingLengthCm: number | null;
          shippingWidthCm: number | null;
          shippingHeightCm: number | null;
        };
      }>;
      pcBuildShippingPackages?: Prisma.JsonValue | null;
      shipment?: { adminAddressSnapshot: Prisma.JsonValue | null } | null;
      payment: { method: string } | null;
    },
    dto: QuoteShippingConfirmationDto,
    availableAhamoveServiceIds?: ReadonlySet<string>,
  ) {
    const subtotal = Number(order.subtotal);
    const vatAmount = Number(order.vatAmount ?? 0);
    const payableMerchandise = subtotal - Number(order.discountAmount ?? 0);
    const physicalPackages = buildShippingPackages(
      order.items,
      dto.pcBuildPackages ?? savedPcBuildPackages(order.pcBuildShippingPackages, order.shipment?.adminAddressSnapshot),
    );
    const ghnItems: GhnPreviewItem[] = physicalPackages;
    const ahaItems: AhamoveParcel[] = physicalPackages.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
      weightGrams: item.weight,
      lengthCm: item.length,
      widthCm: item.width,
      heightCm: item.height,
    }));
    if (!ghnItems.length)
      throw new BadRequestException(
        'Đơn hàng không có sản phẩm để tính phí vận chuyển.',
      );

    if (dto.shippingProvider === 'GHN') {
      const settings = await this.logistics.adminSettings();
      if (!settings.ghn.readyForRates)
        throw new BadRequestException(
          'GHN chưa sẵn sàng báo phí. Kiểm tra cấu hình và địa chỉ lấy hàng.',
        );
      const address = await this.logistics.resolveCheckoutAddress(
        dto.shippingProvinceCode,
        dto.shippingWardCode,
        dto.shippingAddressFormat,
        dto.shippingDistrictCode,
      );
      const input = {
        addressFormat: address.addressFormat,
        provinceName: address.provinceName,
        districtName: address.districtName,
        wardName: address.wardName,
        address: dto.shippingAddressDetail,
        receiverName: order.receiverName,
        receiverPhone: dto.receiverPhone,
        paymentMethod:
          order.payment?.method === 'COD'
            ? ('COD' as const)
            : ('VNPAY' as const),
        items: ghnItems,
        subtotal,
      };
      const first = await this.logistics.previewGhn(input);
      const codAmount =
        order.payment?.method !== 'COD'
          ? 0
          : order.requiresShippingConfirmation
            ? payableMerchandise + vatAmount + first.shippingFee
            : Number(order.totalAmount);
      const final = await this.logistics.previewGhn({ ...input, codAmount });
      return {
        provider: 'GHN' as const,
        serviceId: null,
        fee: final.shippingFee,
        expectedDeliveryTime: final.expectedDeliveryTime,
        environment: settings.ghn.environment,
      };
    }

    const settings = await this.ahamove.adminSettings();
    if (!settings.readyForBooking)
      throw new BadRequestException(
        'Ahamove chưa sẵn sàng báo phí. Kiểm tra cấu hình điểm lấy hàng.',
      );
    if (!(
      availableAhamoveServiceIds?.has(dto.shippingServiceId!) ??
      (await this.ahamove.services()).some(
        (service) => service.id === dto.shippingServiceId,
      )
    ))
      throw new BadRequestException(
        'Dịch vụ Ahamove không còn khả dụng. Hãy tải lại và chọn dịch vụ khác.',
      );
    if (dto.destinationLatitude == null || dto.destinationLongitude == null)
      throw new BadRequestException(
        'Chọn lại địa chỉ từ VietMap để có tọa độ chính xác cho Ahamove.',
      );
    const address = [
      dto.shippingAddressDetail,
      dto.shippingWard,
      dto.shippingDistrict,
      dto.shippingProvince,
    ]
      .filter(Boolean)
      .join(', ');
    const destination = {
      address,
      name: order.receiverName,
      mobile: this.normalizeAhamovePhone(dto.receiverPhone),
      lat: dto.destinationLatitude,
      lng: dto.destinationLongitude,
    };
    const codAmount =
      order.payment?.method !== 'COD'
        ? 0
        : order.requiresShippingConfirmation
          ? payableMerchandise + vatAmount
          : Number(order.totalAmount);
    const input = {
      destination,
      parcels: ahaItems,
      orderCode: 'ADMIN-SHIPPING-QUOTE',
      codAmount,
      serviceId: dto.shippingServiceId!,
      paymentMethod: 'BALANCE' as const,
    };
    const first = await this.ahamove.estimate(input);
    const final =
      order.requiresShippingConfirmation && order.payment?.method === 'COD'
        ? await this.ahamove.estimate({
            ...input,
            codAmount: payableMerchandise + vatAmount + first.fee,
          })
        : first;
    return {
      provider: 'AHAMOVE' as const,
      serviceId: dto.shippingServiceId!,
      fee: final.fee,
      expectedDeliveryTime: null,
      environment: settings.environment,
    };
  }

  async confirmShipping(
    orderId: string,
    adminId: string,
    dto: ConfirmShippingDto,
  ) {
    const quoteOrder = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: shippingItemsInclude, payment: true, shipment: true },
    });
    if (!quoteOrder) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
    if (
      quoteOrder.status !== 'PENDING' ||
      !quoteOrder.requiresShippingConfirmation ||
      quoteOrder.payment?.method !== 'COD'
    )
      throw new ConflictException(
        'Đơn này không còn chờ xác nhận phí giao hàng.',
      );
    const quote = await this.quoteShippingConfirmationForOrder(quoteOrder, dto);
    if (dto.shippingFee !== quote.fee)
      throw new ConflictException(
        'Phí giao hàng đã thay đổi. Hãy tính lại phí trước khi lưu.',
      );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`,
      );
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { payment: true, shipment: true },
      });
      if (!order) throw new NotFoundAppException(ErrorCode.ORDER_NOT_FOUND);
      if (
        order.status !== 'PENDING' ||
        !order.requiresShippingConfirmation ||
        order.payment?.method !== 'COD'
      )
        throw new ConflictException(
          'Đơn này không còn chờ xác nhận phí giao hàng.',
        );
      const previous = {
        receiverPhone: order.receiverPhone,
        shippingAddress: order.shippingAddress,
        shippingFee: Number(order.shippingFee),
        totalAmount: Number(order.totalAmount),
        shippingProvider: order.shippingProvider,
        requiresShippingConfirmation: true,
      };
      const shippingAddress = [
        dto.shippingAddressDetail.trim(),
        dto.shippingWard.trim(),
        dto.shippingAddressFormat === 'LEGACY' ? dto.shippingDistrict : null,
        dto.shippingProvince.trim(),
      ]
        .filter(Boolean)
        .join(', ');
      const totalAmount = this.fromCents(
        this.toCents(
          Number(order.subtotal) - Number(order.discountAmount ?? 0) + Number(order.vatAmount ?? 0) + quote.fee,
        ),
      );
      const updated = await tx.order.update({
        where: { id: orderId },
        data: {
          receiverPhone: dto.receiverPhone.trim(),
          shippingAddressFormat: dto.shippingAddressFormat,
          shippingProvinceCode: dto.shippingProvinceCode,
          shippingProvince: dto.shippingProvince.trim(),
          shippingDistrictCode: dto.shippingDistrictCode ?? null,
          shippingDistrict:
            dto.shippingAddressFormat === 'LEGACY'
              ? (dto.shippingDistrict ?? null)
              : null,
          shippingWardCode: dto.shippingWardCode,
          shippingWard: dto.shippingWard.trim(),
          shippingAddressDetail: dto.shippingAddressDetail.trim(),
          shippingAddress,
          shippingLatitude: dto.destinationLatitude ?? null,
          shippingLongitude: dto.destinationLongitude ?? null,
          shippingFee: quote.fee,
          totalAmount,
          shippingProvider: dto.shippingProvider,
          shippingServiceId:
            dto.shippingProvider === 'AHAMOVE' ? dto.shippingServiceId : null,
          shippingEnvironment: quote.environment,
          shippingFulfillmentMode: 'INTEGRATED',
          requiresShippingConfirmation: false,
          pcBuildShippingPackages: validatePcBuildPackages(
            quoteOrder.items,
            dto.pcBuildPackages ?? savedPcBuildPackages(quoteOrder.pcBuildShippingPackages, quoteOrder.shipment?.adminAddressSnapshot),
          ),
        },
        include: orderInclude,
      });
      await tx.payment.update({
        where: { orderId },
        data: { amount: totalAmount },
      });
      const shipment = await tx.orderShipment.create({
        data: {
          orderId,
          provider: dto.shippingProvider,
          environment: quote.environment,
          serviceId:
            dto.shippingProvider === 'AHAMOVE' ? dto.shippingServiceId! : null,
          status: 'NOT_CREATED',
        },
      });
      await this.writeShipmentFeeFields(tx, 'order_shipments', shipment.id, {
        quotedFee: quote.fee,
      });
      await tx.orderEvent.create({
        data: {
          orderId,
          type: 'SHIPPING_CONFIRMED',
          source: 'ADMIN',
          actorId: adminId,
          message: `Admin xác nhận thông tin giao hàng và phí ${quote.fee.toLocaleString('vi-VN')}₫ qua ${dto.shippingProvider}.`,
          metadata: {
            provider: dto.shippingProvider,
            serviceId: dto.shippingServiceId ?? null,
            shippingFee: quote.fee,
            totalAmount,
          },
        },
      });
      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: 'ORDER_SHIPPING_CONFIRMED',
          resourceType: 'ORDER',
          resourceId: orderId,
          before: previous,
          after: {
            receiverPhone: updated.receiverPhone,
            shippingAddress: updated.shippingAddress,
            shippingFee: Number(updated.shippingFee),
            totalAmount: Number(updated.totalAmount),
            shippingProvider: updated.shippingProvider,
            requiresShippingConfirmation: false,
          },
        },
      });
      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude,
      });
    });
  }

  private mergeLines(items: CreateOrderDto['items']) {
    const merged = new Map<
      string,
      { variantId: string; quantity: number; expectedUnitPrice: number; pcBuild?: CreateOrderDto['items'][number]['pcBuild'] }
    >();
    for (const item of items) {
      const mergeKey = `${item.variantId}:${item.pcBuild?.id ?? 'individual'}`;
      const current = merged.get(mergeKey);
      if (
        current &&
        this.toCents(current.expectedUnitPrice) !==
          this.toCents(item.expectedUnitPrice)
      ) {
        throw new ConflictAppException(ErrorCode.ORDER_PRICE_CHANGED);
      }
      merged.set(mergeKey, {
        variantId: item.variantId,
        quantity: (current?.quantity ?? 0) + item.quantity,
        expectedUnitPrice: item.expectedUnitPrice,
        ...(item.pcBuild ?? current?.pcBuild ? { pcBuild: item.pcBuild ?? current?.pcBuild } : {}),
      });
    }
    return [...merged.values()];
  }

  private async findIdempotentOrder(
    userId: string | undefined,
    idempotencyKey: string,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { idempotencyKey },
      include: orderInclude,
    });
    if (!order) return null;
    if (order.userId !== (userId ?? null)) {
      throw new ConflictAppException(ErrorCode.ORDER_IDEMPOTENCY_CONFLICT);
    }
    return order;
  }

  private createOrderCode() {
    return `VNX-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  }

  private async withPaymentUrl<
    T extends {
      id: string;
      orderCode: string;
      totalAmount: unknown;
      expiresAt: Date | null;
      status: string;
      payment: {
        id: string;
        method: string;
        status: string;
        createdAt: Date;
      } | null;
    },
  >(order: T, clientIp: string) {
    if (
      order.payment?.method !== 'VNPAY' ||
      order.payment.status !== 'PENDING' ||
      order.status !== 'PENDING' ||
      !order.expiresAt ||
      order.expiresAt <= new Date()
    )
      return order;
    return {
      ...order,
      paymentUrl: await this.vnpay.createPaymentUrl({
        paymentId: order.payment.id,
        orderCode: order.orderCode,
        amount: Number(order.totalAmount),
        clientIp,
        expiresAt: order.expiresAt,
        createdAt: order.payment.createdAt,
      }),
    };
  }

  private toCents(value: number) {
    return Math.round((value + Number.EPSILON) * 100);
  }

  private fromCents(value: number) {
    return value / 100;
  }

  private calculateVatAmount(subtotal: number, vatRate: number) {
    return Math.round((subtotal * vatRate) / 100);
  }
}
