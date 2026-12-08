import {
  BadRequestException,
  Body,
  Delete,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccessTokenGuard } from 'src/common/guards/access-token.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import type { AuthUser } from 'src/common/auth/auth-user.type';
import { ChatGateway } from './chat.gateway';
import { ChatTelegramService } from './chat-telegram.service';
import { ChatService } from './chat.service';
import { FacebookMessengerService } from './facebook-messenger.service';
import { StorageService } from '../storage/storage.service';
import { MAX_SIZE } from '../storage/constants/storage-folder.enum';

@ApiTags('Chat')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Controller('chat')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly gateway: ChatGateway,
    private readonly telegram: ChatTelegramService,
    private readonly facebook: FacebookMessengerService,
    private readonly storage: StorageService,
  ) {}

  @Post('mine/messages/image')
  @Roles('CUSTOMER')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SIZE } }))
  async sendMineImage(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
    @Body('content') content?: string,
    @Body('batchGroupId') batchGroupId?: string,
  ) {
    await this.chat.assertCustomerRole(user.userId);
    const uploaded = await this.storage.uploadImage(
      file,
      `chat/${user.userId}`,
    );
    try {
      const message = await this.chat.sendFromWeb(
        user.userId,
        user.role,
        content ?? '',
        undefined,
        uploaded.objectKey,
        undefined,
        undefined,
        false,
        batchGroupId,
      );
      this.gateway.emitMessage(message.conversationId, user.userId, message);
      return message;
    } catch (error) {
      await this.storage
        .removeObject(uploaded.objectKey)
        .catch(() => undefined);
      throw error;
    }
  }

  @Get('messages/:id/image')
  @Roles('CUSTOMER', 'ADMIN')
  async messageImage(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res() response: Response,
  ) {
    const objectKey = await this.chat.getMessageImageForUser(
      id,
      user.userId,
      user.role,
    );
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('Cache-Control', 'private, no-store');
    (await this.storage.getObjectStream(objectKey)).pipe(response);
  }

  @Get('mine')
  @Roles('CUSTOMER')
  async mine(@CurrentUser() user: AuthUser) {
    await this.chat.assertCustomerRole(user.userId);
    return this.chat.getMine(user.userId);
  }

  @Get('mine/messages')
  @Roles('CUSTOMER')
  async mineMessages(
    @CurrentUser() user: AuthUser,
    @Query('before') before?: string,
  ) {
    await this.chat.assertCustomerRole(user.userId);
    return this.chat.listMessages(user.userId, user.role, undefined, before);
  }

  @Post('mine/messages')
  @Roles('CUSTOMER')
  async sendMine(
    @CurrentUser() user: AuthUser,
    @Body() body: { content: string; imageStorageKey?: string },
  ) {
    const message = await this.chat.sendFromWeb(
      user.userId,
      user.role,
      body?.content ?? '',
      undefined,
      body?.imageStorageKey,
    );
    this.gateway.emitMessage(message.conversationId, user.userId, message);
    void this.gateway.respondWithAi(message.id);
    return message;
  }

  @Post('mine/messages/product-advice')
  @Roles('CUSTOMER')
  async sendProductAdvice(
    @CurrentUser() user: AuthUser,
    @Body() body: { productId: string; variantId?: string },
  ) {
    await this.chat.assertCustomerRole(user.userId);
    const message = await this.chat.sendProductAdvice(
      user.userId,
      body?.productId,
      body?.variantId,
    );
    this.gateway.emitMessage(message.conversationId, user.userId, message);
    return message;
  }

  @Get('admin/conversations')
  @Roles('ADMIN')
  async conversations(
    @CurrentUser() user: AuthUser,
    @Query('q') q?: string,
    @Query('status') status?: string,
  ) {
    await this.chat.assertAdminRole(user.userId);
    const [web, facebook] = await Promise.all([
      this.chat.listConversations(q, status),
      this.facebook.listConversations(q, status),
    ]);
    return [
      ...web.map((item) => ({
        ...item,
        customer: item.customer ?? {
          id: '',
          fullName: item.guestName ?? 'Khách vãng lai',
          email: item.guestPhone ?? '',
        },
        channel: 'WEB' as const,
      })),
      ...facebook,
    ].sort((a, b) =>
      new Date(b.lastMessageAt ?? 0).getTime() - new Date(a.lastMessageAt ?? 0).getTime(),
    );
  }

  @Get('admin/staff')
  @Roles('ADMIN')
  async staff(@CurrentUser() user: AuthUser) {
    await this.chat.assertAdminRole(user.userId);
    return this.chat.listChatAdmins();
  }

  @Post('admin/conversations/:id/claim')
  @Roles('ADMIN')
  async claimConversation(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.chat.assertAdminRole(user.userId);
    const state = await this.chat.claimConversation(id, user.userId);
    this.gateway.emitConversation(id, state);
    return state;
  }

  @Patch('admin/conversations/:id/control-mode')
  @Roles('ADMIN')
  async controlMode(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { mode?: string }) {
    await this.chat.assertAdminRole(user.userId);
    if (!['AI_ACTIVE', 'AI_ASSIST'].includes(body?.mode ?? '')) throw new BadRequestException('Chế độ điều khiển không hợp lệ.');
    const state = await this.chat.setControlMode(id, user.userId, body.mode as 'AI_ACTIVE' | 'AI_ASSIST');
    this.gateway.emitConversation(id, state);
    return state;
  }

  @Post('admin/conversations/:id/transfer')
  @Roles('ADMIN')
  async requestTransfer(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { targetAdminId?: string }) {
    await this.chat.assertAdminRole(user.userId);
    if (!body?.targetAdminId || typeof body.targetAdminId !== 'string') throw new BadRequestException('Chọn nhân viên nhận chuyển giao.');
    const state = await this.chat.requestTransfer(id, user.userId, body.targetAdminId);
    this.gateway.emitConversation(id, state);
    return state;
  }

  @Post('admin/conversations/:id/transfer/accept')
  @Roles('ADMIN')
  async acceptTransfer(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.chat.assertAdminRole(user.userId);
    const state = await this.chat.acceptTransfer(id, user.userId);
    this.gateway.emitConversation(id, state);
    return state;
  }

  @Delete('admin/conversations/:id/transfer')
  @Roles('ADMIN')
  async cancelTransfer(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.chat.assertAdminRole(user.userId);
    const state = await this.chat.cancelTransfer(id, user.userId);
    this.gateway.emitConversation(id, state);
    return state;
  }

  @Get('admin/telegram/link')
  @Roles('ADMIN')
  async telegramLink(@CurrentUser() user: AuthUser) {
    await this.chat.assertAdminRole(user.userId);
    return this.telegram.settingsLinkStatus(user.userId);
  }

  @Get('admin/telegram/settings')
  @Roles('ADMIN')
  async telegramSettings(@CurrentUser() user: AuthUser) {
    await this.chat.assertAdminRole(user.userId);
    return this.telegram.adminSettings();
  }

  @Post('admin/telegram/group-pairing')
  @Roles('ADMIN')
  async createTelegramGroupPairing(
    @CurrentUser() user: AuthUser,
    @Body() body: { botToken?: string },
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (body?.botToken !== undefined && (typeof body.botToken !== 'string' || body.botToken.length > 256))
      throw new BadRequestException('Bot Token Telegram không hợp lệ.');
    return this.telegram.createGroupPairingCode(body ?? {});
  }

  @Post('admin/telegram/group-pairing/discover')
  @Roles('ADMIN')
  async discoverTelegramGroupPairing(
    @CurrentUser() user: AuthUser,
    @Body() body: { code: string },
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (typeof body?.code !== 'string' || !/^[A-Fa-f0-9]{12}$/.test(body.code.trim()))
      throw new BadRequestException('Mã ghép nhóm Telegram không hợp lệ.');
    return this.telegram.discoverGroupPairing(body.code);
  }

  @Post('admin/telegram/test')
  @Roles('ADMIN')
  async testTelegramSettings(
    @CurrentUser() user: AuthUser,
    @Body() body: { botToken?: string; groupChatId?: string },
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (
      (body?.botToken !== undefined &&
        (typeof body.botToken !== 'string' || body.botToken.length > 256)) ||
      (body?.groupChatId !== undefined &&
        (typeof body.groupChatId !== 'string' ||
          !/^-?\d+$/.test(body.groupChatId.trim()) ||
          body.groupChatId.length > 32))
    )
      throw new BadRequestException('Bot Token hoặc Group ID không hợp lệ.');
    return this.telegram.testAdminSettings(body ?? {});
  }

  @Patch('admin/telegram/settings')
  @Roles('ADMIN')
  async saveTelegramSettings(
    @CurrentUser() user: AuthUser,
    @Body() body: { botToken?: string; groupChatId: string; mode?: 'WEBHOOK' | 'LONG_POLLING' },
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (
      (body?.botToken !== undefined && typeof body.botToken !== 'string') ||
      typeof body?.groupChatId !== 'string' ||
      !/^-?\d+$/.test(body.groupChatId.trim()) ||
      body.groupChatId.length > 32 ||
      (body.botToken !== undefined && body.botToken.length > 256) ||
      (body.mode !== undefined && body.mode !== 'WEBHOOK' && body.mode !== 'LONG_POLLING')
    )
      throw new BadRequestException('Bot Token hoặc Group ID không hợp lệ.');
    return this.telegram.saveAdminSettings(user.userId, body);
  }

  @Delete('admin/telegram/settings')
  @Roles('ADMIN')
  async disableTelegramSettings(@CurrentUser() user: AuthUser) {
    await this.chat.assertAdminRole(user.userId);
    return this.telegram.disableAdminSettings();
  }

  @Post('admin/telegram/link-code')
  @Roles('ADMIN')
  async telegramLinkCode(@CurrentUser() user: AuthUser) {
    await this.chat.assertAdminRole(user.userId);
    return this.chat.createTelegramLinkCode(user.userId);
  }

  @Post('admin/telegram/retry')
  @Roles('ADMIN')
  async retryTelegram(@CurrentUser() user: AuthUser) {
    await this.chat.assertAdminRole(user.userId);
    return this.chat.retryFailedTelegramDeliveries();
  }

  @Get('admin/conversations/:id/messages')
  @Roles('ADMIN')
  async messages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('before') before?: string,
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (id.startsWith('fb_')) return this.facebook.listMessages(id);
    return this.chat.listMessages(user.userId, user.role, id, before);
  }

  @Post('admin/conversations/:id/messages')
  @Roles('ADMIN')
  async sendAdmin(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { content: string; imageStorageKey?: string },
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (id.startsWith('fb_')) {
      if (body?.imageStorageKey)
        throw new BadRequestException(
          'Chưa hỗ trợ gửi ảnh cho hội thoại Facebook.',
        );
      return this.facebook.sendAdminMessage(
        id,
        user.userId,
        body?.content ?? '',
      );
    }
    const message = await this.chat.sendFromWeb(
      user.userId,
      user.role,
      body?.content ?? '',
      id,
      body?.imageStorageKey,
    );
    const recipient = await this.chat.recipientForConversation(id);
    if (recipient.customerId) this.gateway.emitMessage(id, recipient.customerId, message);
    else if (recipient.guestSessionHash) this.gateway.emitGuestMessage(id, recipient.guestSessionHash, message);
    return message;
  }

  @Post('admin/conversations/:id/messages/product')
  @Roles('ADMIN')
  async sendAdminProduct(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      productId: string;
      variantId?: string;
      batchGroupId?: string;
    },
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (id.startsWith('fb_'))
      throw new BadRequestException(
        'Gửi thẻ sản phẩm hiện chỉ hỗ trợ hội thoại trên website.',
      );
    const message = await this.chat.sendAdminProduct(
      user.userId,
      id,
      body?.productId,
      body?.variantId,
      body?.batchGroupId,
    );
    const recipient = await this.chat.recipientForConversation(id);
    if (recipient.customerId)
      this.gateway.emitMessage(id, recipient.customerId, message);
    else if (recipient.guestSessionHash)
      this.gateway.emitGuestMessage(id, recipient.guestSessionHash, message);
    return message;
  }

  @Post('admin/conversations/:id/messages/image')
  @Roles('ADMIN')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SIZE } }))
  async sendAdminImage(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('content') content?: string,
    @Body('batchGroupId') batchGroupId?: string,
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (id.startsWith('fb_'))
      throw new BadRequestException(
        'Chưa hỗ trợ gửi ảnh cho hội thoại Facebook.',
      );
    const uploaded = await this.storage.uploadImage(
      file,
      `chat/${user.userId}`,
    );
    try {
      const message = await this.chat.sendFromWeb(
        user.userId,
        user.role,
        content ?? '',
        id,
        uploaded.objectKey,
        undefined,
        undefined,
        false,
        batchGroupId,
      );
      const recipient = await this.chat.recipientForConversation(id);
      if (recipient.customerId) this.gateway.emitMessage(id, recipient.customerId, message);
      else if (recipient.guestSessionHash) this.gateway.emitGuestMessage(id, recipient.guestSessionHash, message);
      return message;
    } catch (error) {
      await this.storage
        .removeObject(uploaded.objectKey)
        .catch(() => undefined);
      throw error;
    }
  }

  @Patch('admin/conversations/:id/status')
  @Roles('ADMIN')
  async status(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: 'OPEN' | 'CLOSED' },
  ) {
    await this.chat.assertAdminRole(user.userId);
    if (body?.status !== 'OPEN' && body?.status !== 'CLOSED')
      throw new BadRequestException('Trạng thái hội thoại không hợp lệ.');
    if (id.startsWith('fb_')) return this.facebook.setStatus(id, body.status);
    const result = await this.chat.setStatus(id, body.status, user.userId);
    this.gateway.emitConversation(id, result);
    return result;
  }
}
