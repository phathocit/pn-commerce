import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OptionalAccessTokenGuard } from 'src/common/guards/optional-access-token.guard';
import { Env } from 'config/env.config';
import { redisKey } from 'src/infrastructure/redis/redis-key.util';
import { CartService } from './cart.service';
import { AddToCartDto, ValidateCartItemDto } from './dto/add-to-cart.dto';
import {
  ImportLocalCartDto,
  PrepareBuyNowCartDto,
  UpdateCartQuantityDto,
  UpdateCartSelectionDto,
  UpdateAllCartSelectionDto,
} from './dto/persistent-cart.dto';
import type { CartItemValidationResponse } from './responses/cart.response';

@ApiTags('Commerce - Cart')
@Controller('cart')
@UseGuards(OptionalAccessTokenGuard)
export class CartController {
  private readonly guestCookieName = 'vnx_cart_id';
  private readonly guestCartTtlSeconds = 30 * 24 * 60 * 60;
  private readonly userCartTtlSeconds = 90 * 24 * 60 * 60;

  constructor(
    private readonly cartService: CartService,
    private readonly configService: ConfigService<Env, true>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Đọc giỏ hàng hiện tại từ Redis' })
  async getCart(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    const ttl = request.user ? this.userCartTtlSeconds : this.guestCartTtlSeconds;
    return this.cartService.getPersistentCart(owner.key, ttl);
  }

  @Post('local-import')
  @ApiOperation({ summary: 'Nhập một lần giỏ local cũ vào Redis' })
  async importLocalCart(
    @Body() dto: ImportLocalCartDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    const ttl = request.user ? this.userCartTtlSeconds : this.guestCartTtlSeconds;
    return this.cartService.importLocalCart(
      owner.key,
      dto.migrationId,
      ttl,
      dto.items,
    );
  }

  @Post('items')
  @ApiOperation({ summary: 'Thêm sản phẩm vào giỏ Redis' })
  async addPersistentItem(
    @Body() dto: AddToCartDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    const ttl = request.user ? this.userCartTtlSeconds : this.guestCartTtlSeconds;
    return this.cartService.addPersistentItem(owner.key, ttl, dto);
  }

  @Post('buy-now')
  @ApiOperation({ summary: 'Đảm bảo có đúng một dòng sản phẩm và chỉ chọn dòng đó để mua ngay' })
  async prepareBuyNow(
    @Body() dto: PrepareBuyNowCartDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    const ttl = request.user ? this.userCartTtlSeconds : this.guestCartTtlSeconds;
    return this.cartService.prepareBuyNow(owner.key, ttl, dto.productId, dto.variantId, dto.expectedUnitPrice);
  }

  @Put('items/:variantId')
  @ApiOperation({ summary: 'Cập nhật số lượng sản phẩm trong giỏ Redis' })
  async setQuantity(
    @Param('variantId') variantId: string,
    @Body() dto: UpdateCartQuantityDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    const ttl = request.user ? this.userCartTtlSeconds : this.guestCartTtlSeconds;
    return this.cartService.setPersistentQuantity(
      owner.key,
      ttl,
      variantId,
      dto.quantity,
    );
  }

  @Patch('items/:variantId')
  @ApiOperation({ summary: 'Cập nhật lựa chọn thanh toán của sản phẩm' })
  async setSelection(
    @Param('variantId') variantId: string,
    @Body() dto: UpdateCartSelectionDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    const ttl = request.user ? this.userCartTtlSeconds : this.guestCartTtlSeconds;
    return this.cartService.setPersistentSelection(
      owner.key,
      ttl,
      variantId,
      dto.selected,
    );
  }

  @Patch('selection')
  @ApiOperation({ summary: 'Cập nhật lựa chọn thanh toán cho toàn bộ giỏ Redis' })
  async setAllSelection(
    @Body() dto: UpdateAllCartSelectionDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    const ttl = request.user ? this.userCartTtlSeconds : this.guestCartTtlSeconds;
    return this.cartService.setPersistentCartSelectionAll(owner.key, ttl, dto.selected);
  }

  @Delete('items/:variantId')
  @ApiOperation({ summary: 'Xóa một sản phẩm khỏi giỏ Redis' })
  async removeItem(
    @Param('variantId') variantId: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    const ttl = request.user ? this.userCartTtlSeconds : this.guestCartTtlSeconds;
    return this.cartService.removePersistentItem(owner.key, ttl, variantId);
  }

  @Delete()
  @ApiOperation({ summary: 'Xóa toàn bộ giỏ Redis hiện tại' })
  async clearCart(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const owner = await this.resolveOwner(request, response);
    return this.cartService.clearPersistentCart(owner.key);
  }

  // ======================================================
  // VALIDATE CART ITEM (PUBLIC)
  // ======================================================

  @Post('validate-item')
  @ApiOperation({
    summary:
      'Kiểm tra tính hợp lệ của phiên bản sản phẩm khi thêm vào giỏ hàng (Chặn CONTACT, kiểm tra FIXED & tồn kho)',
  })
  validateCartItem(
    @Body() dto: ValidateCartItemDto,
  ): Promise<CartItemValidationResponse> {
    return this.cartService.validateCartItem(dto);
  }

  // ======================================================
  // RESOLVE CART ITEMS (PUBLIC BATCH)
  // ======================================================

  @Post('resolve-items')
  @ApiOperation({
    summary:
      'Làm mới dữ liệu giỏ hàng hàng loạt (đọc giá mới nhất, tồn kho, slug canonical, tên, ảnh, trạng thái mua hàng)',
  })
  resolveItems(
    @Body() dto: import('./dto/resolve-cart-items.dto').ResolveCartItemsDto,
  ): Promise<import('./responses/cart.response').ResolveCartItemsResponse> {
    return this.cartService.resolveItems(dto);
  }

  private async resolveOwner(
    request: Request,
    response: Response,
  ): Promise<{ key: string }> {
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const cookieValue = cookies?.[this.guestCookieName];
    const guestCartId =
      typeof cookieValue === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        cookieValue,
      )
        ? cookieValue
        : null;

    if (request.user) {
      if (guestCartId) {
        await this.cartService.mergeGuestCart(request.user.userId, guestCartId);
        response.clearCookie(this.guestCookieName, this.guestCookieOptions());
      }
      return { key: redisKey.userCart(request.user.userId) };
    }

    const id = guestCartId ?? randomUUID();
    // Refresh the browser cookie alongside Redis' sliding TTL so an active
    // guest does not lose access to their cart after the original 30 days.
    response.cookie(this.guestCookieName, id, {
      ...this.guestCookieOptions(),
      maxAge: this.guestCartTtlSeconds * 1000,
    });
    return { key: redisKey.guestCart(id) };
  }

  private guestCookieOptions() {
    const secureSetting = this.configService.get('AUTH_COOKIE_SECURE', {
      infer: true,
    });
    const nodeEnv = this.configService.getOrThrow('NODE_ENV', { infer: true });
    return {
      httpOnly: true,
      secure: nodeEnv === 'production' || secureSetting === 'true',
      sameSite: 'lax' as const,
      path: '/api/v1/cart',
    };
  }
}
