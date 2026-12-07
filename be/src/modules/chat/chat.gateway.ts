import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket, type DefaultEventsMap } from 'socket.io';
import { TokenService } from 'src/infrastructure/security/token.service';
import { AuthSessionService } from 'src/modules/auth/service/auth-session.service';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { ChatService } from './chat.service';
import { ChatAiService } from './chat-ai.service';
import { getClientIpFromHeaders } from 'src/common/utils/client-ip.util';
import { isAllowedSocketOrigin } from 'src/common/utils/socket-origin.util';
import { RedisService } from 'src/infrastructure/redis/redis.service';

type ChatSocketData = {
  userId?: string;
  role?: string;
  guestHash?: string;
  authCheckTimer?: ReturnType<typeof setInterval>;
};
type ChatSocket = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  ChatSocketData
>;

@WebSocketGateway({
  namespace: '/chat',
  cors: {
    origin: (origin, callback) => callback(null, isAllowedSocketOrigin(origin)),
    credentials: true,
  },
  allowRequest: (request, callback) => {
    callback(null, isAllowedSocketOrigin(request.headers.origin));
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);
  @WebSocketServer() server!: Server;

  constructor(
    private readonly tokens: TokenService,
    private readonly sessions: AuthSessionService,
    private readonly prisma: PrismaService,
    private readonly chatService: ChatService,
    private readonly chatAi: ChatAiService,
    private readonly redis: RedisService,
  ) {}

  async handleConnection(client: ChatSocket) {
    try {
      const raw = client.handshake.auth?.token as string | undefined;
      if (!raw) {
        const guestToken = client.handshake.auth?.guestToken as string | undefined;
        const guestId = this.chatService.guestUserId(guestToken ?? '');
        const guestHash = guestId.slice('guest-'.length);
        client.data.userId = guestId;
        client.data.role = 'GUEST';
        client.data.guestHash = guestHash;
        await client.join(`chat:guest:${guestHash}`);
        client.data.authCheckTimer = setInterval(() => {
          void this.assertSocketAuthorization(client).catch(() => client.disconnect(true));
        }, 30_000);
        return;
      }
      const payload = await this.tokens.verifyAccessToken(raw);
      const session = await this.sessions.get(payload.sid);
      if (!session || session.userId !== payload.sub)
        throw new Error('Invalid session');
      const user = await this.prisma.user.findFirst({
        where: { id: payload.sub, status: 'ACTIVE', deletedAt: null },
        select: { id: true, role: { select: { roleName: true } } },
      });
      if (!user || !['ADMIN', 'CUSTOMER'].includes(user.role.roleName))
        throw new Error('Inactive user');
      client.data.userId = user.id;
      client.data.role = user.role.roleName;
      await client.join(
        user.role.roleName === 'ADMIN'
          ? 'chat:admins'
          : `chat:customer:${user.id}`,
      );
      if (user.role.roleName === 'ADMIN') await this.registerAdminPresence(client);
      client.data.authCheckTimer = setInterval(() => {
        void this.assertSocketAuthorization(client).then(() => user.role.roleName === 'ADMIN' ? this.registerAdminPresence(client) : undefined).catch(() => client.disconnect(true));
      }, 30_000);
    } catch {
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: ChatSocket) {
    if (client.data.authCheckTimer) clearInterval(client.data.authCheckTimer);
    if (client.data.role === 'ADMIN' && client.data.userId) {
      const key = `chat:presence:admin:${client.data.userId}`;
      const redis = this.redis.getClient();
      await redis.srem(key, client.id).catch(() => 0);
      const remaining = await redis.scard(key).catch(() => 1);
      if (!remaining) {
        await redis.del(key).catch(() => 0);
        await this.chatService.notifyAssignedAdminOffline(client.data.userId).catch(() => undefined);
      }
    }
  }

  private async registerAdminPresence(client: ChatSocket) {
    if (!client.data.userId) return;
    const redis = this.redis.getClient();
    const key = `chat:presence:admin:${client.data.userId}`;
    await redis.sadd(key, client.id);
    await redis.expire(key, 90);
  }

  @SubscribeMessage('chat:send')
  async sendMessage(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() body: { content?: string; conversationId?: string },
  ) {
    const userId = client.data.userId;
    const role = client.data.role;
    if (!userId || !role) throw new WsException('Unauthorized');
    try {
      await this.assertSocketAuthorization(client);
      const message = await this.chatService.sendFromWeb(
        userId,
        role,
        body?.content ?? '',
        body?.conversationId,
        undefined,
        undefined,
        role === 'GUEST' ? this.clientIp(client) : undefined,
      );
      const recipient = await this.chatService.recipientForConversation(message.conversationId);
      if (recipient.customerId) this.emitMessage(message.conversationId, recipient.customerId, message);
      else if (recipient.guestSessionHash) this.emitGuestMessage(message.conversationId, recipient.guestSessionHash, message);
      if (role === 'CUSTOMER' || role === 'GUEST')
        void this.respondWithAi(message.id);
      return { event: 'chat:sent', data: message };
    } catch (error) {
      throw new WsException(
        error instanceof Error ? error.message : 'Không thể gửi tin nhắn',
      );
    }
  }

  private async assertSocketAuthorization(client: ChatSocket) {
    if (client.data.role === 'GUEST') {
      const token = client.handshake.auth?.guestToken as string | undefined;
      const guestId = this.chatService.guestUserId(token ?? '');
      if (guestId !== client.data.userId || guestId.slice('guest-'.length) !== client.data.guestHash)
        throw new Error('Unauthorized');
      return;
    }
    const raw = client.handshake.auth?.token as string | undefined;
    if (!raw || !client.data.userId || !client.data.role)
      throw new Error('Unauthorized');
    const payload = await this.tokens.verifyAccessToken(raw);
    const session = await this.sessions.get(payload.sid);
    if (
      !session ||
      session.userId !== client.data.userId ||
      payload.sub !== client.data.userId
    )
      throw new Error('Unauthorized');
    const user = await this.prisma.user.findFirst({
      where: { id: client.data.userId, status: 'ACTIVE', deletedAt: null },
      select: { role: { select: { roleName: true } } },
    });
    if (
      user?.role.roleName !== client.data.role ||
      payload.role !== client.data.role
    )
      throw new Error('Unauthorized');
  }

  private clientIp(client: ChatSocket) {
    return getClientIpFromHeaders(
      client.handshake.headers,
      client.handshake.address,
    );
  }

  async respondWithAi(messageId: string) {
    let acceptedConversationId: string | null = null;
    try {
      const result = await this.chatAi.replyToCustomerMessage(messageId, async (conversationId) => {
        acceptedConversationId = conversationId;
        const recipient = await this.chatService.recipientForConversation(conversationId);
        if (recipient.customerId) this.emitAiStatus(conversationId, recipient.customerId, 'working');
        else if (recipient.guestSessionHash) this.emitGuestAiStatus(conversationId, recipient.guestSessionHash, 'working');
      });
      if (!result) return;
      const reply = result.message;
      const recipient = await this.chatService.recipientForConversation(
        reply.conversationId,
      );
      if (recipient.customerId)
        this.emitMessage(reply.conversationId, recipient.customerId, reply);
      else if (recipient.guestSessionHash)
        this.emitGuestMessage(reply.conversationId, recipient.guestSessionHash, reply);
      if (result.state) this.emitConversation(reply.conversationId, result.state);
    } catch (error) {
      this.logger.warn(
        `Unable to publish AI reply: ${error instanceof Error ? error.name : 'UnknownError'}.`,
      );
    } finally {
      if (acceptedConversationId) {
        const recipient = await this.chatService.recipientForConversation(acceptedConversationId).catch(() => null);
        if (recipient?.customerId) this.emitAiStatus(acceptedConversationId, recipient.customerId, 'idle');
        else if (recipient?.guestSessionHash) this.emitGuestAiStatus(acceptedConversationId, recipient.guestSessionHash, 'idle');
      }
    }
  }

  private emitAiStatus(conversationId: string, customerId: string, status: 'working' | 'idle') {
    void this.emitToAuthorizedSockets(`chat:customer:${customerId}`, 'chat:ai:status', { conversationId, status }).catch(() => undefined);
  }

  private emitGuestAiStatus(conversationId: string, guestHash: string, status: 'working' | 'idle') {
    this.server?.to(`chat:guest:${guestHash}`).emit('chat:ai:status', { conversationId, status });
  }

  emitMessage(conversationId: string, customerId: string, message: unknown) {
    const visibility =
      message && typeof message === 'object' && 'visibility' in message
        ? (message as { visibility?: unknown }).visibility
        : undefined;
    if (visibility === 'CUSTOMER')
      void this.emitToAuthorizedSockets(
        `chat:customer:${customerId}`,
        'chat:message',
        message,
      ).catch(() => undefined);
    void this.emitToAuthorizedSockets(
      'chat:admins',
      'chat:message',
      { ...(message as object), conversationId },
    ).catch(() => undefined);
  }

  emitGuestMessage(conversationId: string, guestHash: string, message: unknown) {
    const visibility = message && typeof message === 'object' && 'visibility' in message
      ? (message as { visibility?: unknown }).visibility
      : undefined;
    if (visibility === 'CUSTOMER')
      this.server?.to(`chat:guest:${guestHash}`).emit('chat:message', message);
    void this.emitToAuthorizedSockets(
      'chat:admins',
      'chat:message',
      { ...(message as object), conversationId },
    ).catch(() => undefined);
  }

  emitConversation(conversationId: string, data: unknown) {
    void this.emitToAuthorizedSockets(
      'chat:admins',
      'chat:conversation',
      { ...(data as object), conversationId },
    ).catch(() => undefined);
  }

  emitAdminMessage(conversationId: string, message: unknown) {
    void this.emitToAuthorizedSockets(
      'chat:admins',
      'chat:message',
      { ...(message as object), conversationId },
    ).catch(() => undefined);
  }

  emitShipmentUpdate(update: { orderId: string; orderCode: string; provider: string; externalId: string; status: string; subStatus?: string | null;
    deliveryStatus?: string | null; deliveryFailureComment?: string | null; deliveryFailedAt?: Date | null;
    cancelByUser?: boolean | null; cancelComment?: string | null; lastSyncedAt: Date }) {
    void this.emitToAuthorizedSockets(
      'chat:admins',
      'logistics:shipment',
      update,
    ).catch(() => undefined);
  }

  private async emitToAuthorizedSockets(
    room: string,
    event: string,
    payload: unknown,
  ) {
    if (!this.server) return;
    const sockets = (await this.server.in(room).fetchSockets()) as unknown as ChatSocket[];
    const authorized: string[] = [];
    await Promise.all(sockets.map(async (socket) => {
      try {
        await this.assertSocketAuthorization(socket);
        authorized.push(socket.id);
      } catch {
        this.server.in(socket.id).disconnectSockets(true);
      }
    }));
    if (authorized.length) this.server.to(authorized).emit(event, payload);
  }
}
