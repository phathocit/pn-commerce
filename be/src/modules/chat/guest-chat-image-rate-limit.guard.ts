import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { getClientIp } from 'src/common/utils/client-ip.util';
import { ChatService } from './chat.service';

@Injectable()
export class GuestChatImageRateLimitGuard implements CanActivate {
  constructor(private readonly chat: ChatService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const guestId = this.chat.guestUserId(request.header('x-chat-session') ?? '');
    await this.chat.reserveGuestSendRate(guestId, getClientIp(request));
    return true;
  }
}
