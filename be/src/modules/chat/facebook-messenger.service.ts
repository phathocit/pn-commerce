import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from 'config/env.config';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { IntegrationSettingsService } from 'src/modules/integrations/integration-settings.service';
import { NotificationsService } from 'src/modules/notifications/notifications.service';
import { ChatGateway } from './chat.gateway';

type FbWebhookMessage = {
  mid?: string;
  text?: string;
  is_echo?: boolean;
  attachments?: unknown[];
};
export type FbWebhookEvent = {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: FbWebhookMessage;
};
export type FbWebhookEntry = { id?: string; messaging?: FbWebhookEvent[] };

@Injectable()
export class FacebookMessengerService {
  private readonly logger = new Logger(FacebookMessengerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly integrations: IntegrationSettingsService,
    private readonly notifications: NotificationsService,
    private readonly gateway: ChatGateway,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async processWebhook(entries: FbWebhookEntry[]) {
    for (const entry of entries) {
      for (const event of entry.messaging ?? []) {
        const message = event.message;
        const senderId = event.sender?.id;
        const mid = message?.mid;
        if (!message || !senderId || !mid || message.is_echo) continue;
        const content = message.text?.trim() || (message.attachments?.length ? '[Khách gửi tệp đính kèm]' : '');
        if (!content) continue;
        const createdAt = typeof event.timestamp === 'number' && Number.isFinite(event.timestamp)
          ? new Date(event.timestamp)
          : new Date();
        const displayName = `Khách Facebook · ${senderId.slice(-5)}`;
        const result = await this.prisma.$transaction(async (tx) => {
          const conversation = await tx.facebookConversation.upsert({
            where: { pageScopedUserId: senderId },
            create: { pageScopedUserId: senderId, displayName, status: 'OPEN', lastMessageAt: createdAt },
            update: { status: 'OPEN', lastMessageAt: createdAt },
          });
          const saved = await tx.facebookMessage.upsert({
            where: { facebookMessageId: mid },
            create: {
              conversationId: conversation.id,
              direction: 'INBOUND',
              senderName: conversation.displayName,
              content: content.slice(0, 4096),
              facebookMessageId: mid,
              createdAt,
            },
            update: {},
          });
          const dedupeKey = `facebook-message:${mid}`;
          await this.notifications.recordForAdmins(tx, {
            type: 'CHAT_MESSAGE',
            title: `Tin nhắn Facebook từ ${conversation.displayName}`,
            body: content.replace(/\s+/g, ' ').slice(0, 180),
            href: `/admin/chat?conversationId=fb_${conversation.id}`,
            dedupeKey,
          });
          return { conversation, message: saved, dedupeKey };
        });
        this.gateway.emitAdminMessage(`fb_${result.conversation.id}`, this.serializeMessage(result.conversation.id, result.message));
        void this.notifications.publishDedupeKey(result.dedupeKey).catch(() => undefined);
      }
    }
  }

  async listConversations(search?: string, status?: string) {
    const query = search?.trim().slice(0, 100);
    const records = await this.prisma.facebookConversation.findMany({
      where: {
        ...(status === 'OPEN' || status === 'CLOSED' ? { status } : {}),
        ...(query ? { OR: [
          { displayName: { contains: query, mode: 'insensitive' } },
          { pageScopedUserId: { contains: query } },
        ] } : {}),
      },
      orderBy: [{ lastMessageAt: 'desc' }, { updatedAt: 'desc' }],
      take: 100,
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    return records.map((record) => ({
      id: `fb_${record.id}`,
      channel: 'FACEBOOK' as const,
      status: record.status,
      lastMessageAt: record.lastMessageAt,
      adminReadAt: record.adminReadAt,
      customer: { id: record.pageScopedUserId, fullName: record.displayName, email: 'Facebook Messenger' },
      messages: record.messages.map((message) => ({
        content: message.content,
        senderName: message.senderName,
        source: message.direction === 'INBOUND' ? 'FACEBOOK_CUSTOMER' : 'FACEBOOK_ADMIN',
        createdAt: message.createdAt,
        visibility: 'CUSTOMER' as const,
      })),
      unread: Boolean(record.messages[0]?.direction === 'INBOUND' &&
        (!record.adminReadAt || record.messages[0].createdAt > record.adminReadAt)),
    }));
  }

  async listMessages(conversationId: string) {
    const id = this.idFromRoute(conversationId);
    const conversation = await this.prisma.facebookConversation.findUnique({ where: { id } });
    if (!conversation) throw new NotFoundException('Không tìm thấy hội thoại Facebook.');
    await this.prisma.facebookConversation.update({ where: { id }, data: { adminReadAt: new Date() } });
    const records = await this.prisma.facebookMessage.findMany({
      where: { conversationId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 200,
    });
    return {
      conversation: { id: conversationId },
      messages: records.map((message) => this.serializeMessage(id, message)),
      hasMore: false,
    };
  }

  async sendAdminMessage(conversationId: string, adminId: string, rawContent: string) {
    const id = this.idFromRoute(conversationId);
    const content = rawContent?.trim();
    if (!content || content.length > 3500) throw new BadRequestException('Tin nhắn phải có từ 1 đến 3500 ký tự.');
    const [conversation, settings, admin] = await Promise.all([
      this.prisma.facebookConversation.findUnique({ where: { id } }),
      this.integrations.facebookRuntimeSettings(),
      this.prisma.user.findUnique({ where: { id: adminId }, select: { fullName: true } }),
    ]);
    if (!conversation) throw new NotFoundException('Không tìm thấy hội thoại Facebook.');
    if (!settings) throw new BadRequestException('Cấu hình Facebook Messenger chưa sẵn sàng.');
    const version = this.config.get('META_GRAPH_API_VERSION', { infer: true });
    let response: Response;
    let data: { message_id?: string; error?: { message?: string; code?: number; error_subcode?: number } };
    try {
      response = await fetch(`https://graph.facebook.com/${version}/${settings.pageId}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${settings.pageAccessToken}` },
        body: JSON.stringify({ recipient: { id: conversation.pageScopedUserId }, message: { text: content }, messaging_type: 'RESPONSE' }),
        signal: AbortSignal.timeout(12_000),
      });
      data = await response.json() as typeof data;
    } catch {
      throw new BadGatewayException('Không kết nối được Meta để gửi tin nhắn. Hãy thử lại.');
    }
    if (!response.ok || !data.message_id) {
      this.logger.warn(`Messenger Send API rejected reply (HTTP ${response.status}, code ${data.error?.code ?? 'unknown'}).`);
      const code = data.error?.code;
      const message = code === 190
        ? 'Page Access Token đã hết hạn hoặc bị thu hồi. Hãy cập nhật token trong Cấu hình hệ thống.'
        : code === 10 || code === 200
          ? 'Token thiếu quyền gửi tin nhắn Messenger (pages_messaging).'
          : 'Meta từ chối gửi tin nhắn. Kiểm tra quyền Page và giới hạn thời gian nhắn tin của Messenger.';
      throw new BadRequestException(message);
    }
    const saved = await this.prisma.$transaction(async (tx) => {
      const message = await tx.facebookMessage.create({
        data: {
          conversationId: id,
          direction: 'OUTBOUND',
          senderName: admin?.fullName ?? 'Quản trị viên',
          content,
          facebookMessageId: data.message_id!,
        },
      });
      await tx.facebookConversation.update({ where: { id }, data: { lastMessageAt: message.createdAt } });
      return message;
    });
    const result = this.serializeMessage(id, saved);
    this.gateway.emitAdminMessage(conversationId, result);
    return result;
  }

  async setStatus(conversationId: string, status: 'OPEN' | 'CLOSED') {
    const id = this.idFromRoute(conversationId);
    const result = await this.prisma.facebookConversation.updateMany({ where: { id }, data: { status } });
    if (!result.count) throw new NotFoundException('Không tìm thấy hội thoại Facebook.');
    this.gateway.emitConversation(conversationId, { id: conversationId, status });
    return { id: conversationId, status };
  }

  private idFromRoute(id: string) {
    if (!id.startsWith('fb_') || id.length < 5) throw new NotFoundException('Không tìm thấy hội thoại Facebook.');
    return id.slice(3);
  }

  private serializeMessage(conversationId: string, message: {
    id: string; senderName: string; direction: 'INBOUND' | 'OUTBOUND'; content: string; createdAt: Date;
  }) {
    return {
      id: `fbmsg_${message.id}`,
      conversationId: `fb_${conversationId}`,
      authorId: null,
      senderName: message.senderName,
      source: message.direction === 'INBOUND' ? 'FACEBOOK_CUSTOMER' : 'FACEBOOK_ADMIN',
      visibility: 'CUSTOMER',
      content: message.content,
      createdAt: message.createdAt,
    };
  }
}
