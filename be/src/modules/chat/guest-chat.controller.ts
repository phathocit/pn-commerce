import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { StorageService } from '../storage/storage.service';
import { MAX_SIZE } from '../storage/constants/storage-folder.enum';
import { getClientIp } from 'src/common/utils/client-ip.util';
import { GuestChatImageRateLimitGuard } from './guest-chat-image-rate-limit.guard';

@Controller('chat/guest')
export class GuestChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly gateway: ChatGateway,
    private readonly storage: StorageService,
  ) {}

  @Get('messages')
  async messages(
    @Headers('x-chat-session') token: string,
    @Req() request: Request,
    @Query('before') before?: string,
  ) {
    const guestId = this.chat.guestUserId(token);
    await this.chat.reserveGuestReadRate(guestId, getClientIp(request));
    return this.chat.listMessages(guestId, 'GUEST', undefined, before);
  }

  @Post('messages')
  async send(
    @Headers('x-chat-session') token: string,
    @Body() body: { content?: string },
    @Req() request: Request,
  ) {
    const guestId = this.chat.guestUserId(token);
    const message = await this.chat.sendFromWeb(
      guestId,
      'GUEST',
      body?.content ?? '',
      undefined,
      undefined,
      undefined,
      getClientIp(request),
    );
    const recipient = await this.chat.recipientForConversation(
      message.conversationId,
    );
    this.gateway.emitGuestMessage(
      message.conversationId,
      recipient.guestSessionHash!,
      message,
    );
    void this.gateway.respondWithAi(message.id);
    return message;
  }

  @Post('messages/image')
  @UseGuards(GuestChatImageRateLimitGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SIZE } }))
  async sendImage(
    @Headers('x-chat-session') token: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('content') content: string | undefined,
    @Body('batchGroupId') batchGroupId: string | undefined,
    @Req() request: Request,
  ) {
    const guestId = this.chat.guestUserId(token);
    const ip = getClientIp(request);
    const uploaded = await this.storage.uploadImage(file, `chat/${guestId}`);
    try {
      const message = await this.chat.sendFromWeb(
        guestId,
        'GUEST',
        content ?? '',
        undefined,
        uploaded.objectKey,
        undefined,
        ip,
        true,
        batchGroupId,
      );
      const recipient = await this.chat.recipientForConversation(
        message.conversationId,
      );
      this.gateway.emitGuestMessage(
        message.conversationId,
        recipient.guestSessionHash!,
        message,
      );
      return message;
    } catch (error) {
      await this.storage
        .removeObject(uploaded.objectKey)
        .catch(() => undefined);
      throw error;
    }
  }

  @Post('messages/product-advice')
  async productAdvice(
    @Headers('x-chat-session') token: string,
    @Body() body: { productId?: string; variantId?: string },
    @Req() request: Request,
  ) {
    const guestId = this.chat.guestUserId(token);
    if (!body?.productId)
      throw new BadRequestException('Sản phẩm chưa hợp lệ.');
    const ip = getClientIp(request);
    await this.chat.reserveGuestSendRate(guestId, ip);
    const message = await this.chat.sendProductAdvice(
      guestId,
      body.productId,
      body.variantId,
      'GUEST',
      ip,
      true,
    );
    const recipient = await this.chat.recipientForConversation(
      message.conversationId,
    );
    this.gateway.emitGuestMessage(
      message.conversationId,
      recipient.guestSessionHash!,
      message,
    );
    return message;
  }

  @Patch('contact')
  async saveContact(
    @Headers('x-chat-session') token: string,
    @Body() body: { name?: string; phone?: string },
    @Req() request: Request,
  ) {
    const guestId = this.chat.guestUserId(token);
    await this.chat.reserveGuestSendRate(guestId, getClientIp(request));
    const result = await this.chat.saveGuestContact(
      guestId,
      body ?? {},
    );
    if (result.id) this.gateway.emitConversation(result.id, result);
    return result;
  }

  @Get('messages/:id/image')
  async image(
    @Headers('x-chat-session') token: string,
    @Param('id') id: string,
    @Res() response: Response,
    @Req() request: Request,
  ) {
    const guestId = this.chat.guestUserId(token);
    await this.chat.reserveGuestReadRate(guestId, getClientIp(request));
    const objectKey = await this.chat.getGuestMessageImage(
      id,
      guestId,
    );
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('Cache-Control', 'private, no-store');
    (await this.storage.getObjectStream(objectKey)).pipe(response);
  }
}
