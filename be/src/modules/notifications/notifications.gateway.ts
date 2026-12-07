import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { TokenService } from 'src/infrastructure/security/token.service';
import { AuthSessionService } from 'src/modules/auth/service/auth-session.service';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { isAllowedSocketOrigin } from 'src/common/utils/socket-origin.util';

type NotificationSocket = Socket & {
  data: { userId?: string; authCheckTimer?: ReturnType<typeof setInterval> };
};

@WebSocketGateway({
  namespace: '/notifications',
  cors: {
    origin: (origin, callback) => callback(null, isAllowedSocketOrigin(origin)),
    credentials: true,
  },
  allowRequest: (request, callback) => {
    callback(null, isAllowedSocketOrigin(request.headers.origin));
  },
})
export class NotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server!: Server;

  constructor(
    private readonly tokens: TokenService,
    private readonly sessions: AuthSessionService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: NotificationSocket) {
    try {
      const raw = client.handshake.auth?.token as string | undefined;
      if (!raw) throw new Error('Missing access token');
      const payload = await this.tokens.verifyAccessToken(raw);
      const session = await this.sessions.get(payload.sid);
      if (!session || session.userId !== payload.sub)
        throw new Error('Invalid session');
      const user = await this.prisma.user.findFirst({
        where: { id: payload.sub, status: 'ACTIVE', deletedAt: null },
        select: { id: true, role: { select: { roleName: true } } },
      });
      if (user?.role.roleName !== 'ADMIN' || payload.role !== 'ADMIN')
        throw new Error('Admin access required');

      client.data.userId = user.id;
      await client.join(`admin:notifications:${user.id}`);
      client.data.authCheckTimer = setInterval(() => {
        void this.assertAuthorized(client).catch(() => client.disconnect(true));
      }, 30_000);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: NotificationSocket) {
    if (client.data.authCheckTimer) clearInterval(client.data.authCheckTimer);
  }

  private async assertAuthorized(client: NotificationSocket) {
    const raw = client.handshake.auth?.token as string | undefined;
    if (!raw || !client.data.userId) throw new Error('Unauthorized');
    const payload = await this.tokens.verifyAccessToken(raw);
    const session = await this.sessions.get(payload.sid);
    const user = await this.prisma.user.findFirst({
      where: { id: client.data.userId, status: 'ACTIVE', deletedAt: null },
      select: { role: { select: { roleName: true } } },
    });
    if (
      !session ||
      session.userId !== client.data.userId ||
      payload.sub !== client.data.userId ||
      payload.role !== 'ADMIN' ||
      user?.role.roleName !== 'ADMIN'
    )
      throw new Error('Unauthorized');
  }

  emitToAdmin(userId: string, notification: unknown) {
    void this.emitToAuthorizedAdminSockets(userId, notification).catch(
      () => undefined,
    );
  }

  private async emitToAuthorizedAdminSockets(
    userId: string,
    notification: unknown,
  ) {
    if (!this.server) return;
    const room = `admin:notifications:${userId}`;
    const sockets = await this.server.in(room).fetchSockets();
    const authorized: string[] = [];
    await Promise.all(sockets.map(async (socket) => {
      try {
        await this.assertAuthorized(socket as unknown as NotificationSocket);
        authorized.push(socket.id);
      } catch {
        this.server.in(socket.id).disconnectSockets(true);
      }
    }));
    if (authorized.length)
      this.server.to(authorized).emit('admin:notification', notification);
  }
}
