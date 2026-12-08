import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { Env } from 'config/env.config';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { ChatGateway } from './chat.gateway';

type TelegramUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
};
type TelegramMessage = {
  message_id: number;
  message_thread_id?: number;
  date?: number;
  text?: string;
  from?: TelegramUser;
  chat: { id: number; type: string; title?: string };
  reply_to_message?: { message_id: number };
};
type TelegramUpdate = { update_id: number; message?: TelegramMessage };
type TelegramResult<T> = { ok: boolean; result?: T; description?: string };
type TelegramBotInfo = {
  id: number;
  first_name: string;
  username?: string;
};
type TelegramChatInfo = {
  id: number;
  type: string;
  title?: string;
  is_forum?: boolean;
};
type TelegramMemberInfo = {
  status: string;
  can_manage_topics?: boolean;
  can_send_messages?: boolean;
};
type RuntimeConfig = {
  token: string;
  groupChatId: string;
  mode: 'LONG_POLLING' | 'WEBHOOK';
  webhookSecret: string;
};
type EncryptedValue = { ciphertext: string; iv: string; authTag: string };

@Injectable()
export class ChatTelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatTelegramService.name);
  private runtime: RuntimeConfig | null = null;
  private stopped = true;
  private polling = false;
  private worker = false;
  private offset = 0;
  private pollAbort: AbortController | null = null;
  private pollPromise: Promise<void> | null = null;
  private deliveryTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
    private readonly config: ConfigService<Env, true>,
  ) {
    // Telegram credentials are entered in Admin and encrypted before persisting.
  }

  async onModuleInit() {
    const settings = await this.prisma.chatTelegramSettings.findUnique({
      where: { id: 'default' },
    });
    if (!settings?.enabled) {
      this.logger.log('Telegram chat bridge is not configured.');
      return;
    }
    try {
      await this.startRuntime(this.runtimeFromSettings(settings));
    } catch (error) {
      this.logger.error(`Telegram startup failed: ${this.errorText(error)}`);
    }
  }

  async onModuleDestroy() {
    await this.stopRuntime();
  }

  private apiUrl(token: string, method: string) {
    return `https://api.telegram.org/bot${token}/${method}`;
  }

  private async callWith<T>(
    token: string,
    method: string,
    payload?: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<T> {
    const response = await fetch(this.apiUrl(token, method), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(35_000)])
        : AbortSignal.timeout(35_000),
    });
    const result = (await response.json()) as TelegramResult<T>;
    if (!response.ok || !result.ok)
      throw new BadRequestException(
        result.description ?? `Telegram ${method} failed (${response.status})`,
      );
    return result.result as T;
  }

  private encryptionKey() {
    const value = this.config.get('TELEGRAM_CONFIG_ENCRYPTION_KEY', {
      infer: true,
    });
    if (!value)
      throw new Error(
        'Thiếu khóa mã hóa Telegram. Hãy cấu hình TELEGRAM_CONFIG_ENCRYPTION_KEY cho backend.',
      );
    return Buffer.from(value, 'hex');
  }

  private encrypt(value: string): EncryptedValue {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const ciphertext = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    return {
      ciphertext: ciphertext.toString('base64'),
      iv: iv.toString('hex'),
      authTag: cipher.getAuthTag().toString('hex'),
    };
  }

  private decrypt(value: EncryptedValue): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey(),
      Buffer.from(value.iv, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(value.authTag, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(value.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  private runtimeFromSettings(settings: {
    botTokenCiphertext: string;
    botTokenIv: string;
    botTokenAuthTag: string;
    webhookSecretCiphertext: string;
    webhookSecretIv: string;
    webhookSecretAuthTag: string;
    groupChatId: string;
    mode: string | null;
  }): RuntimeConfig {
    return {
      token: this.decrypt({
        ciphertext: settings.botTokenCiphertext,
        iv: settings.botTokenIv,
        authTag: settings.botTokenAuthTag,
      }),
      webhookSecret: this.decrypt({
        ciphertext: settings.webhookSecretCiphertext,
        iv: settings.webhookSecretIv,
        authTag: settings.webhookSecretAuthTag,
      }),
      groupChatId: settings.groupChatId,
      mode: this.resolveMode(settings.mode),
    };
  }

  private async validateBotAndGroup(token: string, groupChatId: string) {
    const bot = await this.callWith<TelegramBotInfo>(token, 'getMe');
    const chat = await this.callWith<TelegramChatInfo>(token, 'getChat', {
      chat_id: groupChatId,
    });
    if (chat.type !== 'supergroup' || !chat.is_forum)
      throw new BadRequestException(
        'Nhóm Telegram phải là supergroup và đã bật Topics (Diễn đàn).',
      );

    const member = await this.callWith<TelegramMemberInfo>(
      token,
      'getChatMember',
      { chat_id: groupChatId, user_id: bot.id },
    );
    if (
      member.status !== 'creator' &&
      (member.status !== 'administrator' || !member.can_manage_topics)
    )
      throw new BadRequestException(
        'Bot cần là quản trị viên của nhóm và có quyền quản lý Topics.',
      );
    if (member.can_send_messages === false)
      throw new BadRequestException('Bot đang bị hạn chế quyền gửi tin nhắn trong nhóm.');

    return { bot, chat };
  }

  private defaultMode(): RuntimeConfig['mode'] {
    return this.config.get('NODE_ENV', { infer: true }) === 'production'
      ? 'WEBHOOK'
      : 'LONG_POLLING';
  }

  private resolveMode(mode: string | null | undefined): RuntimeConfig['mode'] {
    return mode === 'WEBHOOK' || mode === 'LONG_POLLING' ? mode : this.defaultMode();
  }

  private webhookUrl() {
    const url = new URL(
      '/api/v1/chat/telegram/webhook/',
      this.config.get('FRONTEND_URL', { infer: true }),
    );
    if (url.protocol !== 'https:')
      throw new BadRequestException('Telegram webhook cần FRONTEND_URL dùng HTTPS.');
    return url.toString();
  }

  private async configureTransport(runtime: RuntimeConfig) {
    if (runtime.mode === 'LONG_POLLING') {
      await this.callWith(runtime.token, 'deleteWebhook', {
        drop_pending_updates: false,
      });
      return;
    }
    await this.callWith(runtime.token, 'setWebhook', {
      url: this.webhookUrl(),
      secret_token: runtime.webhookSecret,
      allowed_updates: ['message'],
    });
  }

  private async startRuntime(runtime: RuntimeConfig) {
    await this.stopRuntime();
    await this.configureTransport(runtime);
    this.runtime = runtime;
    this.stopped = false;
    if (runtime.mode === 'LONG_POLLING') {
      this.pollAbort = new AbortController();
      this.pollPromise = this.pollLoop(runtime, this.pollAbort.signal).finally(
        () => {
          this.pollPromise = null;
        },
      );
    }
    void this.processDeliveries();
    this.deliveryTimer = setInterval(() => void this.processDeliveries(), 3000);
  }

  private async stopRuntime() {
    this.stopped = true;
    if (this.deliveryTimer) clearInterval(this.deliveryTimer);
    this.deliveryTimer = undefined;
    this.pollAbort?.abort();
    this.pollAbort = null;
    await this.pollPromise?.catch(() => undefined);
    this.pollPromise = null;
    this.runtime = null;
  }

  isEnabled() {
    return Boolean(this.runtime && !this.stopped);
  }

  async adminSettings() {
    const row = await this.prisma.chatTelegramSettings.findUnique({
      where: { id: 'default' },
      select: {
        enabled: true,
        groupChatId: true,
        botUsername: true,
        botName: true,
        mode: true,
        updatedAt: true,
      },
    });
    return {
      configured: Boolean(row),
      enabled: Boolean(row?.enabled && this.isEnabled()),
      groupChatId: row?.groupChatId ?? null,
      botUsername: row?.botUsername ?? null,
      botName: row?.botName ?? null,
      mode: this.resolveMode(row?.mode),
      webhookUrl: this.config.get('FRONTEND_URL', { infer: true }).startsWith('https://') ? this.webhookUrl() : null,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async testAdminSettings(input: {
    botToken?: string;
    groupChatId?: string;
  }) {
    const stored = await this.prisma.chatTelegramSettings.findUnique({
      where: { id: 'default' },
    });
    const token = input.botToken?.trim()
      ? input.botToken.trim()
      : stored
        ? this.decrypt({
            ciphertext: stored.botTokenCiphertext,
            iv: stored.botTokenIv,
            authTag: stored.botTokenAuthTag,
          })
        : '';
    const groupChatId = input.groupChatId?.trim() || stored?.groupChatId || '';
    if (!token || !groupChatId)
      throw new BadRequestException('Nhập Bot Token và Group ID để kiểm tra kết nối.');
    const { bot, chat } = await this.validateBotAndGroup(token, groupChatId);
    return {
      valid: true,
      botName: bot.first_name,
      botUsername: bot.username ?? null,
      groupTitle: chat.title ?? groupChatId,
      groupChatId: String(chat.id),
    };
  }

  async saveAdminSettings(
    adminId: string,
    input: { botToken?: string; groupChatId: string; mode?: RuntimeConfig['mode'] },
  ) {
    const stored = await this.prisma.chatTelegramSettings.findUnique({
      where: { id: 'default' },
    });
    const token = input.botToken?.trim()
      ? input.botToken.trim()
      : stored
        ? this.decrypt({
            ciphertext: stored.botTokenCiphertext,
            iv: stored.botTokenIv,
            authTag: stored.botTokenAuthTag,
          })
        : '';
    const groupChatId = input.groupChatId.trim();
    if (!token || !groupChatId)
      throw new BadRequestException('Nhập Bot Token và Group ID để lưu cấu hình.');
    if (!this.config.get('TELEGRAM_CONFIG_ENCRYPTION_KEY', { infer: true }))
      throw new BadRequestException('Backend chưa cấu hình khóa mã hóa Telegram.');

    const { bot, chat } = await this.validateBotAndGroup(token, groupChatId);
    const groupChanged = Boolean(stored?.groupChatId && stored.groupChatId !== String(chat.id));
    const webhookSecret = stored
      ? this.decrypt({
          ciphertext: stored.webhookSecretCiphertext,
          iv: stored.webhookSecretIv,
          authTag: stored.webhookSecretAuthTag,
        })
      : randomBytes(32).toString('hex');
    const mode = this.resolveMode(input.mode ?? stored?.mode);
    if (mode === 'WEBHOOK') this.webhookUrl();
    const runtime: RuntimeConfig = {
      token,
      groupChatId: String(chat.id),
      webhookSecret,
      mode,
    };

    const encryptedToken = this.encrypt(token);
    const encryptedWebhookSecret = this.encrypt(webhookSecret);
    const previousRuntime = this.runtime;
    if (groupChanged) await this.stopRuntime();
    let settingsPersisted = false;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.chatTelegramSettings.upsert({
          where: { id: 'default' },
          create: {
            id: 'default',
            botTokenCiphertext: encryptedToken.ciphertext,
            botTokenIv: encryptedToken.iv,
            botTokenAuthTag: encryptedToken.authTag,
            webhookSecretCiphertext: encryptedWebhookSecret.ciphertext,
            webhookSecretIv: encryptedWebhookSecret.iv,
            webhookSecretAuthTag: encryptedWebhookSecret.authTag,
            groupChatId: runtime.groupChatId,
            botId: String(bot.id),
            botUsername: bot.username,
            botName: bot.first_name,
            mode,
            enabled: true,
            updatedByAdminId: adminId,
          },
          update: {
            botTokenCiphertext: encryptedToken.ciphertext,
            botTokenIv: encryptedToken.iv,
            botTokenAuthTag: encryptedToken.authTag,
            webhookSecretCiphertext: encryptedWebhookSecret.ciphertext,
            webhookSecretIv: encryptedWebhookSecret.iv,
            webhookSecretAuthTag: encryptedWebhookSecret.authTag,
            groupChatId: runtime.groupChatId,
            botId: String(bot.id),
            botUsername: bot.username,
            botName: bot.first_name,
            mode,
            enabled: true,
            updatedByAdminId: adminId,
            ...(groupChanged ? {
              consultationsThreadId: null, ordersThreadId: null, paymentsThreadId: null,
              shippingThreadId: null, systemThreadId: null,
              reviewsThreadId: null,
            } : {}),
          },
        });

        if (groupChanged) {
          const existingTopics = await tx.chatConversation.findMany({
            where: { telegramThreadId: { not: null } },
            select: { id: true },
          });
          const pendingTopics = await tx.chatTelegramDelivery.findMany({
            where: { eventType: 'CREATE_TOPIC', status: 'PENDING' },
            select: { conversationId: true },
            distinct: ['conversationId'],
          });
          const conversationIds = [...new Set([
            ...existingTopics.map(({ id }) => id),
            ...pendingTopics.map(({ conversationId }) => conversationId),
          ])];

          await tx.chatConversation.updateMany({
            where: { telegramThreadId: { not: null } },
            data: { telegramChatId: null, telegramThreadId: null },
          });
          if (existingTopics.length) {
            await tx.chatMessage.updateMany({
              where: { conversationId: { in: existingTopics.map(({ id }) => id) } },
              data: { telegramMessageId: null },
            });
          }
          await tx.chatTelegramDelivery.deleteMany({ where: { eventType: 'CREATE_TOPIC' } });
          if (conversationIds.length) {
            await tx.chatTelegramDelivery.createMany({
              data: conversationIds.map((conversationId) => ({
                dedupeKey: `topic:${conversationId}:${runtime.groupChatId}`,
                eventType: 'CREATE_TOPIC' as const,
                conversationId,
              })),
              skipDuplicates: true,
            });
          }
        }
      });
      settingsPersisted = true;
      await this.startRuntime(runtime);
    } catch (error) {
      if (groupChanged && !settingsPersisted && previousRuntime) {
        await this.startRuntime(previousRuntime).catch(() => undefined);
      } else {
        await this.prisma.chatTelegramSettings.update({
          where: { id: 'default' },
          data: { enabled: false },
        });
      }
      throw new BadRequestException(
        `Không thể thiết lập Telegram: ${this.errorText(error)}`,
      );
    }
    this.logger.log(
      `Telegram bridge enabled in ${runtime.mode} mode for group ${runtime.groupChatId}.`,
    );
    return this.adminSettings();
  }

  async disableAdminSettings() {
    const stored = await this.prisma.chatTelegramSettings.findUnique({
      where: { id: 'default' },
    });
    if (stored) {
      const token = this.decrypt({
        ciphertext: stored.botTokenCiphertext,
        iv: stored.botTokenIv,
        authTag: stored.botTokenAuthTag,
      });
      await this.stopRuntime();
      await this.callWith(token, 'deleteWebhook', {
        drop_pending_updates: false,
      }).catch((error) =>
        this.logger.warn(`deleteWebhook while disabling: ${this.errorText(error)}`),
      );
      await this.prisma.chatTelegramSettings.update({
        where: { id: 'default' },
        data: { enabled: false },
      });
    }
    await this.stopRuntime();
    return this.adminSettings();
  }

  async settingsLinkStatus(userId: string) {
    const [linkStatus, settings] = await Promise.all([
      this.prisma.chatTelegramAdminLink.findUnique({
        where: { userId },
        select: { telegramUserId: true, createdAt: true },
      }),
      this.adminSettings(),
    ]);
    const [pendingDeliveries, failedDeliveries] = await Promise.all([
      this.prisma.chatTelegramDelivery.count({ where: { status: 'PENDING' } }),
      this.prisma.chatTelegramDelivery.count({ where: { status: 'FAILED' } }),
    ]);
    return {
      linked: Boolean(linkStatus),
      telegramUserId: linkStatus?.telegramUserId ?? null,
      linkedAt: linkStatus?.createdAt ?? null,
      ...settings,
      pendingDeliveries,
      failedDeliveries,
    };
  }

  async createGroupPairingCode(input: { botToken?: string }) {
    const stored = await this.prisma.chatTelegramSettings.findUnique({
      where: { id: 'default' },
    });
    const token = input.botToken?.trim()
      ? input.botToken.trim()
      : stored
        ? this.decrypt({
            ciphertext: stored.botTokenCiphertext,
            iv: stored.botTokenIv,
            authTag: stored.botTokenAuthTag,
          })
        : '';
    if (!token) throw new BadRequestException('Nh?p Bot Token tru?c khi gh?p nh?m.');
    if (this.runtime?.token === token && !this.stopped)
      throw new BadRequestException('Hãy ngắt kết nối Telegram trước khi ghép sang nhóm khác.');
    this.encryptionKey();

    const bot = await this.callWith<TelegramBotInfo>(token, 'getMe');
    if (!bot.username)
      throw new BadRequestException('Bot Telegram chưa có username để tạo lệnh ghép nhóm.');
    const webhook = await this.callWith<{ url?: string }>(token, 'getWebhookInfo');
    if (webhook.url)
      throw new BadRequestException('Bot đang bật webhook. Hãy ngắt kết nối hiện tại rồi tạo mã ghép nhóm mới.');

    const code = randomBytes(6).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    const encryptedToken = this.encrypt(token);
    await this.prisma.chatTelegramGroupPairing.deleteMany();
    await this.prisma.chatTelegramGroupPairing.create({
      data: {
        codeHash: createHash('sha256').update(code).digest('hex'),
        botTokenCiphertext: encryptedToken.ciphertext,
        botTokenIv: encryptedToken.iv,
        botTokenAuthTag: encryptedToken.authTag,
        botUsername: bot.username,
        expiresAt,
      },
    });

    return {
      code,
      commandText: `/connect@${bot.username} ${code}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async discoverGroupPairing(code: string) {
    const normalizedCode = code.trim().toUpperCase();
    if (!/^[A-F0-9]{12}$/.test(normalizedCode))
      throw new BadRequestException('Mã ghép nhóm Telegram không hợp lệ.');

    const codeHash = createHash('sha256').update(normalizedCode).digest('hex');
    const pairing = await this.prisma.chatTelegramGroupPairing.findUnique({
      where: { codeHash },
    });
    if (!pairing)
      throw new BadRequestException('Mã ghép nhóm không tồn tại hoặc đã được sử dụng.');
    if (pairing.expiresAt <= new Date()) {
      await this.prisma.chatTelegramGroupPairing.deleteMany({ where: { id: pairing.id } });
      throw new BadRequestException('Mã ghép nhóm đã hết hạn. Hãy tạo mã mới.');
    }

    const token = this.decrypt({
      ciphertext: pairing.botTokenCiphertext,
      iv: pairing.botTokenIv,
      authTag: pairing.botTokenAuthTag,
    });
    const webhook = await this.callWith<{ url?: string }>(token, 'getWebhookInfo');
    if (webhook.url)
      throw new BadRequestException('Bot đang bật webhook. Hãy ngắt kết nối hiện tại rồi tạo mã ghép nhóm mới.');

    const updates = await this.callWith<TelegramUpdate[]>(
      token,
      'getUpdates',
      {
        offset: Number(pairing.updateOffset),
        timeout: 0,
        limit: 100,
        allowed_updates: ['message'],
      },
    );
    const nextOffset = (updates ?? []).reduce(
      (max, update) => Number.isSafeInteger(update.update_id)
        ? Math.max(max, update.update_id + 1)
        : max,
      Number(pairing.updateOffset),
    );
    if (nextOffset > Number(pairing.updateOffset)) {
      await this.prisma.chatTelegramGroupPairing.updateMany({
        where: { id: pairing.id, codeHash },
        data: { updateOffset: BigInt(nextOffset) },
      });
    }

    const candidateChatIds = new Map<string, string>();
    for (const update of updates ?? []) {
      const message = update.message;
      const text = message?.text?.trim();
      if (!message || !text || !['group', 'supergroup'].includes(message.chat.type)) continue;
      const match = text.match(/^\/connect(?:@([A-Za-z0-9_]+))?\s+([A-Fa-f0-9]{12})\s*$/);
      if (!match || match[2].toUpperCase() !== normalizedCode) continue;
      if (match[1] && match[1].toLowerCase() !== pairing.botUsername.toLowerCase()) continue;
      candidateChatIds.set(String(message.chat.id), message.chat.title ?? String(message.chat.id));
    }

    if (candidateChatIds.size === 0)
      return { found: false, expiresAt: pairing.expiresAt.toISOString() };
    if (candidateChatIds.size > 1) {
      await this.prisma.chatTelegramGroupPairing.deleteMany({ where: { id: pairing.id } });
      throw new BadRequestException('Mã ghép đã được gửi vào nhiều nhóm. Tạo mã mới và chỉ gửi lệnh trong một nhóm.');
    }

    const [groupChatId, groupTitle] = candidateChatIds.entries().next().value as [string, string];
    const { bot, chat } = await this.validateBotAndGroup(token, groupChatId);
    await this.prisma.chatTelegramGroupPairing.deleteMany({ where: { id: pairing.id } });
    return {
      found: true,
      valid: true,
      botName: bot.first_name,
      botUsername: bot.username ?? null,
      groupTitle: chat.title ?? groupTitle,
      groupChatId: String(chat.id),
    };
  }

  private async pollLoop(runtime: RuntimeConfig, signal: AbortSignal) {
    if (this.polling) return;
    this.polling = true;
    try {
      while (!this.stopped && !signal.aborted) {
        try {
          const updates = await this.callWith<TelegramUpdate[]>(
            runtime.token,
            'getUpdates',
            {
              offset: this.offset,
              timeout: 25,
              allowed_updates: ['message'],
            },
            signal,
          );
          for (const update of updates ?? []) {
            this.offset = update.update_id + 1;
            await this.handleUpdate(update, runtime).catch((error) =>
              this.logger.error(
                `Telegram update ${update.update_id}: ${this.errorText(error)}`,
              ),
            );
          }
        } catch (error) {
          if (!this.stopped && !signal.aborted) {
            this.logger.warn(
              `Telegram polling failed: ${this.errorText(error)}`,
            );
            await new Promise((resolve) => setTimeout(resolve, 3000));
          }
        }
      }
    } finally {
      this.polling = false;
    }
  }

  async handleUpdate(update: TelegramUpdate, runtime = this.runtime) {
    if (!runtime) return;
    if (!update || !Number.isSafeInteger(update.update_id)) return;
    const message = update.message;
    const sender = message?.from;
    const text = message?.text?.trim();
    if (!message || !sender || !text || !update.update_id) return;

    // A pairing update may be replayed after the bridge starts. It must not
    // become a customer conversation message or an internal note.
    if (/^\/connect(?:@[A-Za-z0-9_]+)?\s+[A-Fa-f0-9]{12}\s*$/.test(text)) return;

    if (message.chat.type === 'private' && text.startsWith('/link')) {
      const code = text.split(/\s+/)[1]?.toUpperCase();
      await this.consumeLinkCode(sender, code, message.chat.id, runtime);
      return;
    }

    if (
      String(message.chat.id) !== runtime.groupChatId ||
      !message.message_thread_id
    )
      return;
    const link = await this.prisma.chatTelegramAdminLink.findUnique({
      where: { telegramUserId: String(sender.id) },
      select: {
        userId: true,
        user: {
          select: {
            fullName: true,
            role: { select: { roleName: true } },
            status: true,
            deletedAt: true,
          },
        },
      },
    });
    if (
      !link ||
      link.user.role.roleName !== 'ADMIN' ||
      link.user.status !== 'ACTIVE' ||
      link.user.deletedAt
    )
      return;

    const conversation = await this.prisma.chatConversation.findFirst({
      where: {
        telegramChatId: runtime.groupChatId,
        telegramThreadId: message.message_thread_id,
      },
      select: { id: true, customerId: true, guestSessionHash: true },
    });
    if (!conversation) return;
    const repliedMessage = message.reply_to_message
      ? await this.prisma.chatMessage.findFirst({
          where: {
            conversationId: conversation.id,
            telegramMessageId: message.reply_to_message.message_id,
            source: 'WEB_CUSTOMER',
            visibility: 'CUSTOMER',
          },
          select: { id: true },
        })
      : null;
    const createdAt = new Date();
    const saved = await this.prisma
      .$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id = ${conversation.id} FOR UPDATE`;
        const current = await tx.chatConversation.findUnique({ where: { id: conversation.id }, select: { status: true, controlMode: true, assignmentStatus: true, assignedAdminId: true, controlVersion: true } });
        if (!current || current.status !== 'OPEN' || (repliedMessage && current.assignedAdminId && current.assignedAdminId !== link.userId)) return null;
        const created = await tx.chatMessage.create({
          data: {
            conversationId: conversation.id,
            authorId: link.userId,
            senderName: link.user.fullName,
            source: 'TELEGRAM_ADMIN',
            visibility: repliedMessage ? 'CUSTOMER' : 'INTERNAL',
            content: text.slice(0, 4000),
            telegramMessageId: message.message_id,
            telegramUpdateId: BigInt(update.update_id),
            replyToMessageId: repliedMessage?.id,
          },
          select: {
            id: true,
            conversationId: true,
            authorId: true,
            senderName: true,
            source: true,
            visibility: true,
            content: true,
            replyToMessageId: true,
            createdAt: true,
          },
        });
        await tx.chatConversation.update({
          where: { id: conversation.id },
          data: {
            lastMessageAt: createdAt,
            ...(repliedMessage ? {
              controlMode: 'AI_ASSIST', assignmentStatus: 'ASSIGNED', assignedAdminId: link.userId,
              controlVersion: { increment: 1 },
            } : {}),
          },
        });
        if (repliedMessage) await tx.auditLog.create({ data: {
          userId: link.userId, action: 'CHAT_TELEGRAM_TAKEOVER', resourceType: 'CHAT', resourceId: conversation.id,
          before: { controlMode: current.controlMode, assignmentStatus: current.assignmentStatus, assignedAdminId: current.assignedAdminId, controlVersion: current.controlVersion },
          after: { controlMode: 'AI_ASSIST', assignmentStatus: 'ASSIGNED', assignedAdminId: link.userId, controlVersion: current.controlVersion + 1 },
        } });
        return created;
      })
      .catch((error: unknown) => {
        if (this.isUniqueConflict(error)) return null;
        throw error;
      });
    if (saved && saved.visibility === 'CUSTOMER') {
      if (conversation.customerId)
        this.gateway.emitMessage(conversation.id, conversation.customerId, saved);
      else if (conversation.guestSessionHash)
        this.gateway.emitGuestMessage(conversation.id, conversation.guestSessionHash, saved);
    }
    else if (saved) this.gateway.emitAdminMessage(conversation.id, saved);
  }

  async handleWebhook(update: TelegramUpdate, secret: string | undefined) {
    const runtime = this.runtime;
    const expected = runtime?.webhookSecret ?? '';
    if (runtime?.mode !== 'WEBHOOK' || !expected || !secret)
      throw new Error('Webhook authentication failed');
    const left = Buffer.from(expected);
    const right = Buffer.from(secret);
    if (left.length !== right.length || !timingSafeEqual(left, right))
      throw new Error('Webhook authentication failed');
    await this.handleUpdate(update, runtime);
    return { received: true };
  }

  private async consumeLinkCode(
    sender: TelegramUser,
    code: string | undefined,
    privateChatId: number,
    runtime: RuntimeConfig,
  ) {
    if (!code) {
      await this.callWith(runtime.token, 'sendMessage', {
        chat_id: privateChatId,
        text: 'Hãy gửi /link MÃ_LIÊN_KẾT. Tạo mã từ Admin → Cấu hình hệ thống → Telegram Chat.',
      });
      return;
    }
    const codeHash = createHash('sha256').update(code).digest('hex');
    const record = await this.prisma.chatTelegramLinkCode.findFirst({
      where: {
        codeHash,
        expiresAt: { gt: new Date() },
        user: {
          status: 'ACTIVE',
          deletedAt: null,
          role: { roleName: 'ADMIN' },
        },
      },
      select: { id: true, userId: true },
    });
    if (!record) {
      await this.callWith(runtime.token, 'sendMessage', {
        chat_id: privateChatId,
        text: 'Mã không hợp lệ hoặc đã hết hạn. Hãy tạo mã mới trong trang Admin.',
      });
      return;
    }
    try {
      await this.prisma.$transaction([
        this.prisma.chatTelegramAdminLink.upsert({
          where: { userId: record.userId },
          create: { userId: record.userId, telegramUserId: String(sender.id) },
          update: { telegramUserId: String(sender.id) },
        }),
        this.prisma.chatTelegramLinkCode.delete({ where: { id: record.id } }),
      ]);
      await this.callWith(runtime.token, 'sendMessage', {
        chat_id: privateChatId,
        text: 'Tài khoản Telegram đã liên kết với Admin PNTECH.',
      });
    } catch {
      await this.callWith(runtime.token, 'sendMessage', {
        chat_id: privateChatId,
        text: 'Telegram ID này đã được liên kết với một Admin khác.',
      });
    }
  }

  private async processDeliveries() {
    const runtime = this.runtime;
    if (this.worker || this.stopped || !runtime) return;
    this.worker = true;
    try {
      const jobs = await this.prisma.chatTelegramDelivery.findMany({
        where: { status: 'PENDING', availableAt: { lte: new Date() } },
        orderBy: [{ createdAt: 'asc' }],
        take: 10,
      });
      for (const job of jobs) await this.deliver(job, runtime);
    } catch (error) {
      this.logger.error(`Telegram delivery worker: ${this.errorText(error)}`);
    } finally {
      this.worker = false;
    }
  }

  private async deliver(job: {
    id: string;
    eventType: 'CREATE_TOPIC' | 'SEND_MESSAGE';
    conversationId: string;
    messageId: string | null;
    attempts: number;
  }, runtime: RuntimeConfig) {
    try {
      const conversation = await this.prisma.chatConversation.findUnique({
        where: { id: job.conversationId },
        select: {
          id: true,
          customerId: true,
          guestName: true,
          guestPhone: true,
          telegramChatId: true,
          telegramThreadId: true,
          customer: { select: { fullName: true, email: true } },
        },
      });
      if (!conversation) {
        await this.markProcessed(job.id);
        return;
      }
      if (job.eventType === 'CREATE_TOPIC') {
        if (conversation.telegramThreadId !== null) {
          await this.markProcessed(job.id);
          return;
        }
        const title =
          `Chat ${conversation.customer?.fullName ?? conversation.guestName ?? 'Khách vãng lai'} · ${conversation.id.slice(-6)}`.slice(
            0,
            120,
          );
        const topic = await this.callWith<{ message_thread_id: number }>(
          runtime.token,
          'createForumTopic',
          {
            chat_id: runtime.groupChatId,
            name: title,
            icon_color: 7322096,
          },
        );
        await this.prisma.chatConversation.update({
          where: { id: conversation.id },
          data: {
            telegramChatId: runtime.groupChatId,
            telegramThreadId: topic.message_thread_id,
          },
        });
        this.gateway.emitConversation(conversation.id, {
          id: conversation.id,
          telegramReady: true,
        });
      } else {
        const message = job.messageId
          ? await this.prisma.chatMessage.findUnique({
              where: { id: job.messageId },
              select: {
                id: true,
                senderName: true,
                content: true,
                imageStorageKey: true,
                source: true,
                visibility: true,
              },
            })
          : null;
        if (!message || message.visibility !== 'CUSTOMER') {
          await this.markProcessed(job.id);
          return;
        }
        if (
          conversation.telegramThreadId === null ||
          !conversation.telegramChatId
        )
          throw new Error('Đang chờ tạo topic Telegram cho hội thoại.');
        const result = await this.callWith<{ message_id: number }>(
          runtime.token,
          'sendMessage',
          {
            chat_id: conversation.telegramChatId,
            message_thread_id: conversation.telegramThreadId,
            text: `${message.senderName}:\n${message.content}${message.imageStorageKey ? '\nCó ảnh đính kèm — mở hội thoại trên web để xem.' : ''}`,
            disable_web_page_preview: true,
          },
        );
        await this.prisma.chatMessage.update({
          where: { id: message.id },
          data: { telegramMessageId: result.message_id },
        });
      }
      await this.markProcessed(job.id);
    } catch (error) {
      const attempts = job.attempts + 1;
      const backoffSeconds = Math.min(3600, 5 * 2 ** Math.min(attempts, 9));
      await this.prisma.chatTelegramDelivery.update({
        where: { id: job.id },
        data: {
          attempts,
          lastError: this.errorText(error).slice(0, 1000),
          status: attempts >= 20 ? 'FAILED' : 'PENDING',
          availableAt: new Date(Date.now() + backoffSeconds * 1000),
        },
      });
      this.logger.warn(
        `Telegram job ${job.id} failed (attempt ${attempts}): ${this.errorText(error)}`,
      );
    }
  }

  private markProcessed(id: string) {
    return this.prisma.chatTelegramDelivery.update({
      where: { id },
      data: { status: 'PROCESSED', processedAt: new Date(), lastError: null },
    });
  }

  private isUniqueConflict(error: unknown) {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    );
  }
  private errorText(error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }
}
