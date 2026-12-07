import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { ChatTelegramService } from './chat-telegram.service';

@Controller('chat/telegram')
export class ChatTelegramWebhookController {
  constructor(private readonly telegram: ChatTelegramService) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async receive(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() update: { update_id: number; message?: unknown },
  ) {
    try {
      return await this.telegram.handleWebhook(update as never, secret);
    } catch {
      throw new HttpException('Unauthorized webhook', HttpStatus.UNAUTHORIZED);
    }
  }
}
