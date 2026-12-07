import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { RedisService } from 'src/infrastructure/redis/redis.service';
import { redisKey } from 'src/infrastructure/redis/redis-key.util';
import { AddToCartDto, ValidateCartItemDto } from './dto/add-to-cart.dto';
import { ResolveCartItemsDto } from './dto/resolve-cart-items.dto';
import type {
  CartLineInput,
  CartSnapshot,
  CartSnapshotItem,
} from './dto/persistent-cart.dto';
import {
  BadRequestAppException,
  ConflictAppException,
  NotFoundAppException,
} from 'src/common/exceptions/app.exception';
import { ErrorCode } from 'src/common/constants/error-code.constant';
import {
  PricingMode,
  InventoryMode,
  ProductStatus,
} from 'generated/prisma/client';
import type {
  CartItemValidationResponse,
  CartResolvedItem,
  ResolveCartItemsResponse,
} from './responses/cart.response';
import { getEffectivePrice } from '../product/product-pricing';

@Injectable()
export class CartService {
  private readonly logger = new Logger(CartService.name);
  private readonly guestCartTtlSeconds = 30 * 24 * 60 * 60;
  private readonly userCartTtlSeconds = 90 * 24 * 60 * 60;
  private readonly maxCartItems = 50;
  private readonly maxItemQuantity = 99;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
  ) {}

  async getPersistentCart(
    key: string,
    ttlSeconds: number,
  ): Promise<CartSnapshot> {
    const client = this.redisService.getClient();
    const stored = await client.hgetall(key);
    const lines: CartLineInput[] = [];

    for (const [lineId, raw] of Object.entries(stored)) {
      try {
        const value = JSON.parse(raw) as Partial<CartLineInput>;
        const quantity = Number(value.quantity);
        if (!Number.isInteger(quantity) || quantity < 1) continue;
        const variantId = value.variantId ?? lineId;
        const normalizedLineId = value.pcBuild ? `${variantId}::pc:${value.pcBuild.id}` : lineId;
        if (normalizedLineId !== lineId) {
          value.variantId = variantId;
          await client.hset(key, normalizedLineId, JSON.stringify(value));
          await client.hdel(key, lineId);
        }
        lines.push({
          lineId: normalizedLineId,
          variantId,
          quantity: Math.min(quantity, this.maxItemQuantity),
          selected: value.selected !== false,
          ...(value.pcBuild ? { pcBuild: value.pcBuild } : {}),
        });
      } catch {
        this.logger.warn(`Ignoring malformed Redis cart line ${lineId}`);
      }
    }

    if (lines.length === 0) {
      return { items: [], allPurchasable: true };
    }

    await client.expire(key, ttlSeconds);
    const quantitiesByVariant = new Map<string, number>();
    for (const line of lines) quantitiesByVariant.set(line.variantId, (quantitiesByVariant.get(line.variantId) ?? 0) + line.quantity);
    const resolved = await this.resolveItems({ items: [...quantitiesByVariant].map(([variantId, quantity]) => ({ variantId, quantity })) });
    const resolvedByVariant = new Map(resolved.items.map((item) => [item.variantId, item]));
    return {
      allPurchasable: resolved.allPurchasable,
      items: lines.map((storedLine): CartSnapshotItem => {
        const item = resolvedByVariant.get(storedLine.variantId)!;
        return {
          ...item,
          lineId: storedLine.lineId!,
          quantity: storedLine.quantity,
          selected: storedLine.selected,
          ...(storedLine.pcBuild ? { pcBuild: storedLine.pcBuild } : {}),
        };
      }),
    };
  }

  async addPersistentItem(
    key: string,
    ttlSeconds: number,
    dto: AddToCartDto,
  ): Promise<CartSnapshot> {
    const client = this.redisService.getClient();
    const lineId = dto.pcBuild ? `${dto.variantId}::pc:${dto.pcBuild.id}` : dto.variantId;
    const existingRaw = await client.hget(key, lineId);
    const current = this.readLine(existingRaw);
    const nextQuantity = current.quantity + dto.quantity;
    const variantQuantity = Object.entries(await client.hgetall(key)).reduce((sum, [storedId, raw]) => {
      try {
        const stored = JSON.parse(raw) as Partial<CartLineInput>;
        return (stored.variantId ?? storedId) === dto.variantId ? sum + Number(stored.quantity || 0) : sum;
      } catch { return sum; }
    }, 0) + dto.quantity;
    const quantityAlreadyInCart = variantQuantity - dto.quantity;

    const validated = await this.validateCartItem({
      variantId: dto.variantId,
      quantity: variantQuantity,
    }, quantityAlreadyInCart);
    this.assertExpectedPrice(dto.expectedUnitPrice, validated.price);

    const result = Number(
      await client.eval(
        `
          local currentRaw = redis.call('HGET', KEYS[1], ARGV[1])
          local current = { quantity = 0, selected = true }
          if currentRaw then current = cjson.decode(currentRaw) end
          local nextQuantity = (tonumber(current.quantity) or 0) + tonumber(ARGV[3])
          if nextQuantity > tonumber(ARGV[4]) then return -1 end
          if not currentRaw and redis.call('HLEN', KEYS[1]) >= tonumber(ARGV[5]) then return -2 end
          local line = currentRaw and cjson.decode(currentRaw) or {}
          line.variantId = ARGV[2]
          line.quantity = nextQuantity
          line.selected = true
          if ARGV[7] ~= '' then line.pcBuild = cjson.decode(ARGV[7]) end
          redis.call('HSET', KEYS[1], ARGV[1], cjson.encode(line))
          redis.call('EXPIRE', KEYS[1], ARGV[6])
          return nextQuantity
        `,
        1,
        key,
        lineId,
        dto.variantId,
        dto.quantity,
        this.maxItemQuantity,
        this.maxCartItems,
        ttlSeconds,
        dto.pcBuild ? JSON.stringify(dto.pcBuild) : '',
      ),
    );

    if (result === -1) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        { field: 'quantity', message: 'Số lượng tối đa cho một sản phẩm là 99' },
      ]);
    }
    if (result === -2) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        { field: 'items', message: 'Giỏ hàng chỉ hỗ trợ tối đa 50 sản phẩm' },
      ]);
    }

    const snapshot = await this.getPersistentCart(key, ttlSeconds);
    const currentItem = snapshot.items.find((item) => item.lineId === lineId);
    this.assertExpectedPrice(dto.expectedUnitPrice, currentItem?.price ?? Number.NaN);
    return snapshot;
  }

  async prepareBuyNow(
    key: string,
    ttlSeconds: number,
    productId: string,
    variantId: string,
    expectedUnitPrice: number,
  ): Promise<CartSnapshot> {
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        productId,
        status: 'ACTIVE',
        deletedAt: null,
        product: { status: ProductStatus.PUBLISHED, deletedAt: null },
      },
      select: { id: true },
    });
    if (!variant) throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);

    const client = this.redisService.getClient();
    const existing = this.readLine(await client.hget(key, variantId));
    // Validate the quantity that will actually be checked out, even if the
    // variant is already in the cart. Stock may have changed since it was added.
    const validated = await this.validateCartItem({
      variantId,
      quantity: existing.quantity || 1,
    });
    this.assertExpectedPrice(expectedUnitPrice, validated.price);

    const result = Number(await client.eval(
      `
        local target = ARGV[1]
        local ttl = ARGV[2]
        local targetRaw = redis.call('HGET', KEYS[1], target)
        local quantity = 1
        if targetRaw then
          local ok, current = pcall(cjson.decode, targetRaw)
          if ok and tonumber(current.quantity) and tonumber(current.quantity) > 0 then
            quantity = tonumber(current.quantity)
          else
            targetRaw = false
          end
        end
        if not targetRaw and redis.call('HLEN', KEYS[1]) >= tonumber(ARGV[3]) then
          return -2
        end
        for _, field in ipairs(redis.call('HKEYS', KEYS[1])) do
          if field == target then
            local line = targetRaw and cjson.decode(targetRaw) or {}
            line.quantity = quantity
            line.selected = true
            redis.call('HSET', KEYS[1], field, cjson.encode(line))
          else
            local raw = redis.call('HGET', KEYS[1], field)
            local ok, line = pcall(cjson.decode, raw)
            if ok then
              line.selected = false
              redis.call('HSET', KEYS[1], field, cjson.encode(line))
            end
          end
        end
        if not targetRaw then
          redis.call('HSET', KEYS[1], target, cjson.encode({ quantity = 1, selected = true }))
        end
        redis.call('EXPIRE', KEYS[1], ttl)
        return quantity
      `,
      1,
      key,
      variantId,
      ttlSeconds,
      this.maxCartItems,
    ));

    if (result === -2) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        { field: 'items', message: 'Giỏ hàng chỉ hỗ trợ tối đa 50 sản phẩm' },
      ]);
    }

    const snapshot = await this.getPersistentCart(key, ttlSeconds);
    const currentItem = snapshot.items.find((item) => item.variantId === variantId);
    this.assertExpectedPrice(expectedUnitPrice, currentItem?.price ?? Number.NaN);
    return snapshot;
  }

  async setPersistentQuantity(
    key: string,
    ttlSeconds: number,
    lineId: string,
    quantity: number,
  ): Promise<CartSnapshot> {
    const client = this.redisService.getClient();
    const existing = this.readLine(await client.hget(key, lineId));
    if (existing.quantity === 0) {
      throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);
    }

    const variantId = existing.variantId || lineId;
    await this.validateCartItem({ variantId, quantity });
    await client.eval(
      `
        local currentRaw = redis.call('HGET', KEYS[1], ARGV[1])
        if not currentRaw then return 0 end
        local current = cjson.decode(currentRaw)
        current.quantity = tonumber(ARGV[2])
        redis.call('HSET', KEYS[1], ARGV[1], cjson.encode(current))
        redis.call('EXPIRE', KEYS[1], ARGV[3])
        return 1
      `,
      1,
      key,
      lineId,
      quantity,
      ttlSeconds,
    );

    return this.getPersistentCart(key, ttlSeconds);
  }

  async setPersistentSelection(
    key: string,
    ttlSeconds: number,
    lineId: string,
    selected: boolean,
  ): Promise<CartSnapshot> {
    const client = this.redisService.getClient();
    await client.eval(
      `
        local currentRaw = redis.call('HGET', KEYS[1], ARGV[1])
        if not currentRaw then return 0 end
        local current = cjson.decode(currentRaw)
        current.selected = ARGV[2] == '1'
        redis.call('HSET', KEYS[1], ARGV[1], cjson.encode(current))
        redis.call('EXPIRE', KEYS[1], ARGV[3])
        return 1
      `,
      1,
      key,
      lineId,
      selected ? '1' : '0',
      ttlSeconds,
    );

    return this.getPersistentCart(key, ttlSeconds);
  }

  async setPersistentCartSelectionAll(
    key: string,
    ttlSeconds: number,
    selected: boolean,
  ): Promise<CartSnapshot> {
    const client = this.redisService.getClient();
    await client.eval(
      `
        for _, field in ipairs(redis.call('HKEYS', KEYS[1])) do
          local raw = redis.call('HGET', KEYS[1], field)
          local ok, line = pcall(cjson.decode, raw)
          if ok then
            line.selected = ARGV[1] == '1'
            redis.call('HSET', KEYS[1], field, cjson.encode(line))
          end
        end
        if redis.call('HLEN', KEYS[1]) > 0 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
        return 1
      `,
      1,
      key,
      selected ? '1' : '0',
      ttlSeconds,
    );
    return this.getPersistentCart(key, ttlSeconds);
  }

  async removePersistentItem(
    key: string,
    ttlSeconds: number,
    lineId: string,
  ): Promise<CartSnapshot> {
    const client = this.redisService.getClient();
    await client.hdel(key, lineId);
    if ((await client.hlen(key)) === 0) await client.del(key);
    else await client.expire(key, ttlSeconds);
    return this.getPersistentCart(key, ttlSeconds);
  }

  async clearPersistentCart(key: string): Promise<CartSnapshot> {
    await this.redisService.del(key);
    return { items: [], allPurchasable: true };
  }

  async importLocalCart(
    key: string,
    migrationId: string,
    ttlSeconds: number,
    items: CartLineInput[],
  ): Promise<CartSnapshot> {
    const client = this.redisService.getClient();
    const importKey = redisKey.cartImport(migrationId);
    const result = Number(
      await client.eval(
        `
          if redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
          redis.call('SET', KEYS[2], '1', 'EX', ARGV[2])
          local items = cjson.decode(ARGV[1])
          for _, item in ipairs(items) do
            local field = item.variantId
            local incomingQuantity = tonumber(item.quantity) or 1
            local currentRaw = redis.call('HGET', KEYS[1], field)
            local current = { quantity = 0, selected = false }
            if currentRaw then current = cjson.decode(currentRaw) end
            local quantity = math.min(tonumber(current.quantity or 0) + incomingQuantity, tonumber(ARGV[3]))
            local selected = current.selected == true or item.selected == true
            local line = { quantity = quantity, selected = selected, variantId = item.variantId }
            if item.pcBuild then line.pcBuild = item.pcBuild end
            if current.pcBuild then line.pcBuild = current.pcBuild end
            redis.call('HSET', KEYS[1], field, cjson.encode(line))
          end
          if redis.call('HLEN', KEYS[1]) > 0 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
          return 1
        `,
        2,
        key,
        importKey,
        JSON.stringify(items),
        ttlSeconds,
        this.maxItemQuantity,
      ),
    );

    if (result === 1) await client.expire(key, ttlSeconds);
    return this.getPersistentCart(key, ttlSeconds);
  }

  async mergeGuestCart(userId: string, guestCartId: string): Promise<void> {
    await this.redisService.getClient().eval(
      `
        local values = redis.call('HGETALL', KEYS[1])
        for i = 1, #values, 2 do
          local field = values[i]
          local guest = cjson.decode(values[i + 1])
          local userRaw = redis.call('HGET', KEYS[2], field)
          local user = { quantity = 0, selected = false }
          if userRaw then user = cjson.decode(userRaw) end
          local quantity = math.min(tonumber(user.quantity or 0) + tonumber(guest.quantity or 1), tonumber(ARGV[1]))
          local selected = user.selected == true or guest.selected == true
          local line = { quantity = quantity, selected = selected, variantId = guest.variantId or field }
          if guest.pcBuild then line.pcBuild = guest.pcBuild end
          if user.pcBuild then line.pcBuild = user.pcBuild end
          redis.call('HSET', KEYS[2], field, cjson.encode(line))
        end
        redis.call('DEL', KEYS[1])
        if redis.call('HLEN', KEYS[2]) > 0 then redis.call('EXPIRE', KEYS[2], ARGV[2]) end
        return #values / 2
      `,
      2,
      redisKey.guestCart(guestCartId),
      redisKey.userCart(userId),
      this.maxItemQuantity,
      this.userCartTtlSeconds,
    );
  }

  private readLine(raw: string | null): CartLineInput {
    if (!raw) return { variantId: '', quantity: 0, selected: true };
    try {
      const parsed = JSON.parse(raw) as Partial<CartLineInput>;
      const quantity = Number(parsed.quantity);
      return {
        lineId: parsed.lineId,
        variantId: parsed.variantId ?? '',
        quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : 0,
        selected: parsed.selected !== false,
        ...(parsed.pcBuild ? { pcBuild: parsed.pcBuild } : {}),
      };
    } catch {
      return { variantId: '', quantity: 0, selected: true };
    }
  }

  // ======================================================
  // VALIDATE CART ITEM (COMMERCE INTEGRATION GUARD)
  // ======================================================

  async validateCartItem(
    dto: ValidateCartItemDto,
    quantityAlreadyInCart = 0,
  ): Promise<CartItemValidationResponse> {
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: dto.variantId,
        deletedAt: null,
      },
      include: {
        product: {
          include: {
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
          },
        },
        inventories: true,
        discounts: true,
      },
    });

    if (!variant) {
      throw new NotFoundAppException(ErrorCode.PRODUCT_NOT_FOUND);
    }

    if (variant.status !== 'ACTIVE') {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        {
          field: 'variantId',
          message: 'Phiên bản sản phẩm hiện không còn hoạt động',
        },
      ]);
    }

    if (
      variant.product.status !== ProductStatus.PUBLISHED ||
      variant.product.deletedAt !== null
    ) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        {
          field: 'variantId',
          message: 'Sản phẩm chưa được xuất bản hoặc đã ngừng bán',
        },
      ]);
    }

    // GHI CHÚ QUAN TRỌNG THEO SPEC 20-catalog-v2-1 (C03):
    // "CONTACT Variant with null price, ORDER_ON_REQUEST quantity=0: Quote CTA; no zero-price Offer; public cart/checkout reject this Variant at Backend."
    if (variant.pricingMode === PricingMode.CONTACT) {
      throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
        {
          field: 'pricingMode',
          message:
            'Sản phẩm có giá LIÊN HỆ (CONTACT) không thể thêm vào giỏ hàng hoặc thanh toán trực tuyến',
        },
      ]);
    }

    if (variant.pricingMode === PricingMode.FIXED) {
      if (variant.price == null || Number(variant.price) <= 0) {
        throw new BadRequestAppException(ErrorCode.SYS_VALIDATION_ERROR, [
          {
            field: 'price',
            message: 'Giá sản phẩm không hợp lệ (phải lớn hơn 0)',
          },
        ]);
      }
    }

    // Kiểm tra tồn kho theo InventoryMode
    if (variant.inventoryMode === InventoryMode.TRACKED) {
      const totalAvailable = variant.inventories.reduce(
        (sum, inv) => sum + (inv.quantity - inv.reservedQuantity),
        0,
      );

      if (totalAvailable < dto.quantity) {
        const message = quantityAlreadyInCart > 0
          ? quantityAlreadyInCart > totalAvailable
            ? `Giỏ hàng đang có ${quantityAlreadyInCart} sản phẩm này, vượt tồn khả dụng hiện tại (${totalAvailable}). Vui lòng giảm số lượng trong giỏ.`
            : `Bạn đã có ${quantityAlreadyInCart} sản phẩm này trong giỏ. Kho còn tổng cộng ${totalAvailable}, nên chỉ có thể thêm tối đa ${totalAvailable - quantityAlreadyInCart} sản phẩm nữa.`
          : `Kho hiện còn ${totalAvailable} sản phẩm khả dụng, nhưng số lượng yêu cầu là ${dto.quantity}.`;
        throw new BadRequestAppException(ErrorCode.PRODUCT_OUT_OF_STOCK, [
          {
            field: 'quantity',
            message,
          },
        ]);
      }
    } else if (variant.inventoryMode === InventoryMode.ORDER_ON_REQUEST) {
      // ORDER_ON_REQUEST: Không bị xem là hết hàng dù tồn kho = 0 (theo C03 và C05)
      this.logger.log(
        `Variant ${variant.id} is ORDER_ON_REQUEST. Bypassing zero-stock check.`,
      );
    }

    return {
      valid: true,
      variantId: variant.id,
      productId: variant.productId,
      productSlug: variant.product.slug,
      imageUrl: variant.product.images?.[0]?.storageKey ?? null,
      productName: variant.product.name,
      sku: variant.sku,
      price: getEffectivePrice(variant)!,
      comparePrice: getEffectivePrice(variant)! < Number(variant.price) ? Number(variant.price) : null,
      vatRate: variant.product.vatRate ?? 10,
      quantity: dto.quantity,
      inventoryMode: variant.inventoryMode,
      message: 'Sản phẩm hợp lệ để thêm vào giỏ hàng',
    };
  }

  private assertExpectedPrice(expectedPrice: number, actualPrice: number) {
    if (!Number.isFinite(expectedPrice) || Math.round(expectedPrice * 100) !== Math.round(actualPrice * 100)) {
      throw new ConflictAppException(ErrorCode.ORDER_PRICE_CHANGED);
    }
  }

  // ======================================================
  // RESOLVE CART ITEMS (BATCH RECONSTRUCTION & REFRESH)
  // ======================================================

  async resolveItems(
    dto: ResolveCartItemsDto,
  ): Promise<ResolveCartItemsResponse> {
    const results: CartResolvedItem[] = [];

    for (const item of dto.items) {
      const variant = await this.prisma.productVariant.findFirst({
        where: {
          id: item.variantId,
          deletedAt: null,
        },
        include: {
          product: {
            include: {
              images: { orderBy: { sortOrder: 'asc' }, take: 1 },
            },
          },
          inventories: true,
          discounts: true,
          optionValues: {
            include: {
              value: {
                include: {
                  option: true,
                },
              },
            },
          },
        },
      });

      if (!variant) {
        results.push({
          variantId: item.variantId,
          productId: null,
          productSlug: null,
          productName: 'Sản phẩm không còn tồn tại',
          variantName: null,
          sku: null,
          imageUrl: null,
          pricingMode: PricingMode.CONTACT,
          price: null,
          vatRate: 0,
          inventoryMode: InventoryMode.ORDER_ON_REQUEST,
          availableQuantity: null,
          purchasable: false,
          reason: 'PRODUCT_NOT_FOUND',
          message: 'Sản phẩm hoặc phiên bản không còn tồn tại trên hệ thống',
        });
        continue;
      }

      const variantName =
        variant.optionValues && variant.optionValues.length > 0
          ? variant.optionValues.map((ov) => ov.value.value).join(' - ')
          : variant.sku ?? null;

      const imageUrl = variant.product.images?.[0]?.storageKey ?? null;
      const isFixed = variant.pricingMode === PricingMode.FIXED;
      const priceNum = isFixed ? getEffectivePrice(variant) : null;
      const comparePrice = priceNum != null && priceNum < Number(variant.price) ? Number(variant.price) : null;

      // Check soft-delete or unpublished
      if (
        variant.product.status !== ProductStatus.PUBLISHED ||
        variant.product.deletedAt !== null
      ) {
        results.push({
          variantId: variant.id,
          productId: variant.productId,
          productSlug: variant.product.slug,
          productName: variant.product.name,
          variantName,
          sku: variant.sku,
          imageUrl,
          pricingMode: variant.pricingMode,
          price: priceNum,
          comparePrice,
          vatRate: variant.product.vatRate ?? 10,
          inventoryMode: variant.inventoryMode,
          availableQuantity: null,
          purchasable: false,
          reason: 'NOT_PUBLISHED',
          message: 'Sản phẩm chưa được xuất bản hoặc đã ngừng bán',
        });
        continue;
      }

      // Check active
      if (variant.status !== 'ACTIVE') {
        results.push({
          variantId: variant.id,
          productId: variant.productId,
          productSlug: variant.product.slug,
          productName: variant.product.name,
          variantName,
          sku: variant.sku,
          imageUrl,
          pricingMode: variant.pricingMode,
          price: priceNum,
          comparePrice,
          vatRate: variant.product.vatRate ?? 10,
          inventoryMode: variant.inventoryMode,
          availableQuantity: null,
          purchasable: false,
          reason: 'INACTIVE_VARIANT',
          message: 'Phiên bản sản phẩm hiện không còn hoạt động',
        });
        continue;
      }

      // Check CONTACT
      if (variant.pricingMode === PricingMode.CONTACT) {
        results.push({
          variantId: variant.id,
          productId: variant.productId,
          productSlug: variant.product.slug,
          productName: variant.product.name,
          variantName,
          sku: variant.sku,
          imageUrl,
          pricingMode: PricingMode.CONTACT,
          price: null,
          comparePrice: null,
          vatRate: variant.product.vatRate ?? 10,
          inventoryMode: variant.inventoryMode,
          availableQuantity: null,
          purchasable: false,
          reason: 'CONTACT_PRICING',
          message: 'Sản phẩm có giá Liên hệ, không thể đặt hàng trực tuyến',
        });
        continue;
      }

      // Check invalid price
      if (priceNum === null || priceNum <= 0) {
        results.push({
          variantId: variant.id,
          productId: variant.productId,
          productSlug: variant.product.slug,
          productName: variant.product.name,
          variantName,
          sku: variant.sku,
          imageUrl,
          pricingMode: variant.pricingMode,
          price: null,
          comparePrice: null,
          vatRate: variant.product.vatRate ?? 10,
          inventoryMode: variant.inventoryMode,
          availableQuantity: null,
          purchasable: false,
          reason: 'INVALID_PRICE',
          message: 'Giá sản phẩm không hợp lệ',
        });
        continue;
      }

      // Check stock
      if (variant.inventoryMode === InventoryMode.TRACKED) {
        const totalAvailable = variant.inventories.reduce(
          (sum, inv) => sum + (inv.quantity - inv.reservedQuantity),
          0,
        );
        const inStock = totalAvailable >= item.quantity;
        results.push({
          variantId: variant.id,
          productId: variant.productId,
          productSlug: variant.product.slug,
          productName: variant.product.name,
          variantName,
          sku: variant.sku,
          imageUrl,
          pricingMode: PricingMode.FIXED,
          price: priceNum,
          comparePrice,
          vatRate: variant.product.vatRate ?? 10,
          inventoryMode: InventoryMode.TRACKED,
          availableQuantity: totalAvailable,
          purchasable: inStock,
          reason: inStock ? null : 'OUT_OF_STOCK',
          message: inStock
            ? 'Sản phẩm khả dụng'
            : `Tồn kho khả dụng không đủ (còn ${totalAvailable}, yêu cầu ${item.quantity})`,
        });
      } else {
        // ORDER_ON_REQUEST
        results.push({
          variantId: variant.id,
          productId: variant.productId,
          productSlug: variant.product.slug,
          productName: variant.product.name,
          variantName,
          sku: variant.sku,
          imageUrl,
          pricingMode: PricingMode.FIXED,
          price: priceNum,
          comparePrice,
          vatRate: variant.product.vatRate ?? 10,
          inventoryMode: InventoryMode.ORDER_ON_REQUEST,
          availableQuantity: null,
          purchasable: true,
          reason: null,
          message: 'Sản phẩm khả dụng để đặt hàng',
        });
      }
    }

    return {
      items: results,
      allPurchasable: results.length > 0 && results.every((r) => r.purchasable),
    };
  }
}
