import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from 'generated/prisma/client';
import { Env } from 'config/env.config';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { IntegrationSettingsService } from '../integrations/integration-settings.service';
import { ChatService } from './chat.service';
import { ProductService } from '../product/product.service';

type OpenRouterResponse = {
  choices?: Array<{
    message?: { content?: string | Array<{ type?: string; text?: string }> | null };
  }>;
};

@Injectable()
export class ChatAiService {
  private readonly logger = new Logger(ChatAiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly integrationSettings: IntegrationSettingsService,
    private readonly chat: ChatService,
    @Optional() private readonly products?: ProductService,
  ) {}

  async replyToCustomerMessage(messageId: string, onAccepted?: (conversationId: string) => void | Promise<void>) {
    const ai = await this.integrationSettings.aiRuntimeSettings();
    if (!ai.enabled || ai.provider !== 'openrouter' || !ai.apiKey || !ai.model) return null;
    const trigger = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        conversationId: true,
        source: true,
        visibility: true,
        conversation: {
          select: {
            status: true,
            controlMode: true,
            assignmentStatus: true,
            assignedAdminId: true,
            controlVersion: true,
            lastAiTriggerMessageId: true,
            shoppingContext: true,
            messages: {
              where: { visibility: 'CUSTOMER' },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              take: 12,
              select: { id: true, source: true, content: true },
            },
          },
        },
      },
    });
    if (
      !trigger ||
      trigger.source !== 'WEB_CUSTOMER' ||
      trigger.visibility !== 'CUSTOMER' ||
      trigger.conversation.status !== 'OPEN' ||
      !['AI_ACTIVE', 'AI_ASSIST'].includes(trigger.conversation.controlMode) ||
      (trigger.conversation.controlMode === 'AI_ASSIST' && trigger.conversation.assignmentStatus !== 'ASSIGNED') ||
      trigger.conversation.messages[0]?.id !== trigger.id
    ) return null;

    if (trigger.conversation.controlMode === 'AI_ACTIVE') {
      await onAccepted?.(trigger.conversationId);
    }

    const humanRequest = /\b(nhân viên|tư vấn viên|người thật|gặp nhân viên|nói chuyện với người|chuyển cho nhân viên)\b/i.test(trigger.conversation.messages[0].content);
    const firstAssistantReply = !trigger.conversation.messages.some((message) => message.id !== trigger.id && message.source !== 'WEB_CUSTOMER');
    if (humanRequest && trigger.conversation.controlMode === 'AI_ACTIVE') {
      const greeting = firstAssistantReply ? 'Chào bạn, mình là trợ lý PNTECH. ' : '';
      const handoff = await this.chat.handoffToHuman(trigger.conversationId, trigger.id, trigger.conversation.controlVersion, greeting + 'Mình chuyển cuộc trò chuyện cho nhân viên hỗ trợ. Bạn vui lòng chờ nhân viên tư vấn nhé.');
      return handoff ? { message: handoff.message, state: handoff.state } : null;
    }

    const history = trigger.conversation.messages
      .slice()
      .reverse()
      .map((message) => ({
        role: message.source === 'WEB_CUSTOMER' ? 'user' : 'assistant',
        content: message.content,
      }));
    const currentMessage = trigger.conversation.messages[0].content.trim();
    const simpleGreeting = /^(xin ch\u00e0o|ch\u00e0o|hello|hi|alo)[!.?,\s]*$/i.test(currentMessage);
    const simpleThanks = /^(c\u1ea3m \u01a1n|c\u00e1m \u01a1n|thanks|thank you)[!.?,\s]*$/i.test(currentMessage);
    if (!this.products) {
      const notice = 'Mình chưa thể tra cứu danh mục sản phẩm an toàn lúc này. Mình chuyển cuộc trò chuyện cho nhân viên hỗ trợ để kiểm tra giúp bạn nhé.';
      return this.handoffOrInternalNote(trigger.conversationId, trigger.id, trigger.conversation.controlMode, trigger.conversation.controlVersion, firstAssistantReply, notice);
    }

    let catalogCandidates: any[] = [];
    try {
      // Greetings and thanks have a fixed, catalog-safe response below, so do not spend
      // an OpenRouter request classifying messages that need no model interpretation.
      if (this.products && !simpleGreeting && !simpleThanks) {
        const definitions = await this.products.getChatFilterDefinitions();
        const extraction = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${ai.apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': this.config.get('FRONTEND_URL', { infer: true }), 'X-Title': 'PNTECH' },
          body: JSON.stringify({
            model: ai.model,
            messages: [
              { role: 'system', content: `Return JSON only: {"isProductQuestion":boolean,"q":string|null,"minPrice":number|null,"maxPrice":number|null,"specs":object}. Set isProductQuestion true only when the newest customer request seeks help finding, comparing, or asking about a product sold by PNTECH. Set false for arithmetic, general knowledge, or unrelated requests, even when older chat messages mention products. Normalize budgets to VND (20 triệu = 20000000; 20k = 20000). NUMBER specs must be plain numbers in their stored unit; BOOLEAN uses true/false. Use only specification keys below; SELECT values must exactly match a supplied value. Never infer missing requirements. Specification catalog: ${JSON.stringify(definitions.map(({ key, label, dataType, unit, options }) => ({ key, label, dataType, unit, options: options.map((option) => option.value) })))}` },
              ...history,
            ],
            max_tokens: 220, temperature: 0, response_format: { type: 'json_object' }, reasoning: { enabled: false },
          }),
          signal: AbortSignal.timeout(20_000),
        });
        if (extraction.ok) {
          const payload = await extraction.json() as OpenRouterResponse;
          const raw = payload.choices?.[0]?.message?.content;
          const text = Array.isArray(raw) ? raw.map((part) => part.text ?? '').join('') : raw ?? '';
          const parsed = JSON.parse(text) as { isProductQuestion?: unknown; q?: unknown; minPrice?: unknown; maxPrice?: unknown; specs?: unknown };
          const allowed = new Set(definitions.map((definition) => definition.key));
          const specs: Record<string, string> = {};
          if (parsed.specs && typeof parsed.specs === 'object' && !Array.isArray(parsed.specs)) {
            for (const [key, value] of Object.entries(parsed.specs as Record<string, unknown>).slice(0, 5)) {
              if (!allowed.has(key) || typeof value !== 'string' || value.length > 80) continue;
              const definition = definitions.find((item) => item.key === key);
              const normalizedValue = value.trim();
              if (!normalizedValue) continue;
              if (definition?.dataType === 'SELECT' && !definition.options.some((option) => option.value === normalizedValue)) continue;
              if (definition?.dataType === 'NUMBER' && !Number.isFinite(Number(normalizedValue))) continue;
              if (definition?.dataType === 'BOOLEAN' && !['true', 'false'].includes(normalizedValue.toLowerCase())) continue;
              specs[key] = normalizedValue;
            }
          }
          const numberOrNull = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(value, 1_000_000_000) : undefined;
          const q = typeof parsed.q === 'string' ? parsed.q.trim().slice(0, 120) : '';
          const minPrice = numberOrNull(parsed.minPrice);
          const maxPrice = numberOrNull(parsed.maxPrice);
          const hasCriteria = parsed.isProductQuestion === true && Boolean(q || minPrice != null || maxPrice != null || Object.keys(specs).length);
          catalogCandidates = hasCriteria ? await this.products.findForChat({ q, minPrice, maxPrice, specs }) : [];
        } else {
          this.logger.warn(`OpenRouter criteria extraction failed with HTTP ${extraction.status}.`);
          return this.handoffOrInternalNote(trigger.conversationId, trigger.id, trigger.conversation.controlMode, trigger.conversation.controlVersion, firstAssistantReply);
        }
      }
      let answer: string;
      if (!catalogCandidates.length) {
        if (simpleGreeting) {
          answer = 'Chào bạn! Mình có thể tư vấn các sản phẩm đang có trong danh mục PNTECH. Bạn đang quan tâm sản phẩm nào?';
        } else if (simpleThanks) {
          answer = 'Không có gì! Mình sẵn sàng hỗ trợ bạn tìm hiểu sản phẩm PNTECH.';
        } else {
          const notice = 'Mình chưa tìm thấy sản phẩm phù hợp trong danh mục đang kinh doanh. Mình chuyển nhân viên kiểm tra thêm; bạn vui lòng chờ phản hồi nhé.';
          return this.handoffOrInternalNote(trigger.conversationId, trigger.id, trigger.conversation.controlMode, trigger.conversation.controlVersion, firstAssistantReply, notice);
        }
      } else {
        answer = this.renderCatalogAnswer(catalogCandidates, firstAssistantReply);
      }
      const message = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id = ${trigger.conversationId} FOR UPDATE`;
        const current = await tx.chatConversation.findUnique({ where: { id: trigger.conversationId }, select: { status: true, controlMode: true, controlVersion: true, lastAiTriggerMessageId: true } });
        if (!current || current.status !== 'OPEN' || current.controlMode !== trigger.conversation.controlMode || current.controlVersion !== trigger.conversation.controlVersion || current.lastAiTriggerMessageId === trigger.id) return null;
        const latest = await tx.chatMessage.findFirst({
          where: { conversationId: trigger.conversationId, visibility: 'CUSTOMER' },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true },
        });
        if (latest?.id !== trigger.id) return null;

        const message = await tx.chatMessage.create({
          data: {
            conversationId: trigger.conversationId,
            authorId: null,
            senderName: 'PNTECH AI',
            source: trigger.conversation.controlMode === 'AI_ASSIST' ? 'AI_SUGGESTION' : 'AI_ASSISTANT',
            visibility: trigger.conversation.controlMode === 'AI_ASSIST' ? 'INTERNAL' : 'CUSTOMER',
            content: answer,
            productContext: Prisma.DbNull,
          },
          select: {
            id: true,
            conversationId: true,
            authorId: true,
            senderName: true,
            source: true,
            visibility: true,
            content: true,
            imageStorageKey: true,
            productContext: true,
            batchGroupId: true,
            replyToMessageId: true,
            createdAt: true,
          },
        });
        await tx.chatConversation.update({
          where: { id: trigger.conversationId },
          data: { lastMessageAt: message.createdAt, lastAiTriggerMessageId: trigger.id },
        });
        return message;
      });
      return message ? { message, state: null } : null;
    } catch (error) {
      this.logger.warn(
        `OpenRouter chat reply failed: ${error instanceof Error ? error.name : 'UnknownError'}.`,
      );
      return this.handoffOrInternalNote(trigger.conversationId, trigger.id, trigger.conversation.controlMode, trigger.conversation.controlVersion, firstAssistantReply);
    }
  }

  private renderCatalogAnswer(candidates: any[], firstAssistantReply: boolean) {
    const greeting = firstAssistantReply ? 'Chào bạn! ' : '';
    const formatPrice = (value: string | null) => value == null
      ? 'Giá: liên hệ'
      : `Giá hiện tại: ${new Intl.NumberFormat('vi-VN').format(Number(value))} ₫`;
    const items = candidates.slice(0, 3).map((product, index) => {
      const variant = product.variants[0];
      const specs = [...product.specifications, ...variant.specifications]
        .filter((spec: { name: string; value: string }) => spec.name && spec.value)
        .slice(0, 5)
        .map((spec: { name: string; value: string }) => `${spec.name}: ${spec.value}`);
      const stock = variant.inventoryMode === 'TRACKED'
        ? Number(variant.availableQuantity) > 0 ? `Còn ${variant.availableQuantity} sản phẩm` : 'Hiện hết hàng'
        : 'Nhận đặt hàng';
      return `${index + 1}. ${product.name}${product.brand ? ` (${product.brand})` : ''}\n${formatPrice(variant.price)} · ${stock}${specs.length ? `\n${specs.join(' · ')}` : ''}`;
    });
    return `${greeting}Mình tra được các sản phẩm đang kinh doanh phù hợp trong hệ thống:\n\n${items.join('\n\n')}\n\nBạn muốn mình so sánh thêm mẫu nào?`.slice(0, 3500);
  }

  private async handoffOrInternalNote(
    conversationId: string,
    messageId: string,
    controlMode: string,
    controlVersion: number,
    firstAssistantReply: boolean,
    notice = 'Mình đang gặp trục trặc khi tra cứu để tư vấn chính xác. Mình chuyển cuộc trò chuyện cho nhân viên hỗ trợ; bạn vui lòng chờ nhân viên phản hồi nhé.',
  ) {
    if (controlMode === 'AI_ASSIST') {
      const suggestion = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM chat_conversations WHERE id = ${conversationId} FOR UPDATE`;
        const current = await tx.chatConversation.findUnique({ where: { id: conversationId }, select: { status: true, controlMode: true, controlVersion: true, assignmentStatus: true, lastAiTriggerMessageId: true } });
        if (!current || current.status !== 'OPEN' || current.controlMode !== 'AI_ASSIST' || current.controlVersion !== controlVersion || current.assignmentStatus !== 'ASSIGNED' || current.lastAiTriggerMessageId === messageId) return null;
        const latest = await tx.chatMessage.findFirst({ where: { conversationId, visibility: 'CUSTOMER' }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } });
        if (latest?.id !== messageId) return null;
        const message = await tx.chatMessage.create({
          data: { conversationId, authorId: null, senderName: 'PNTECH AI', source: 'AI_SUGGESTION', visibility: 'INTERNAL', content: `AI không thể tư vấn tự động: ${notice}`, productContext: Prisma.DbNull },
          select: { id: true, conversationId: true, authorId: true, senderName: true, source: true, visibility: true, content: true, imageStorageKey: true, productContext: true, batchGroupId: true, replyToMessageId: true, createdAt: true },
        });
        await tx.chatConversation.update({ where: { id: conversationId }, data: { lastMessageAt: message.createdAt, lastAiTriggerMessageId: messageId } });
        return message;
      });
      return suggestion ? { message: suggestion, state: null } : null;
    }
    if (controlMode !== 'AI_ACTIVE') return null;
    const greeting = firstAssistantReply ? 'Chào bạn! ' : '';
    const message = `${greeting}${notice}`;
    try {
      const handoff = await this.chat.handoffToHuman(conversationId, messageId, controlVersion, message);
      return handoff ? { message: handoff.message, state: handoff.state } : null;
    } catch (error) {
      this.logger.warn(`AI failure handoff failed: ${error instanceof Error ? error.name : 'UnknownError'}.`);
      return null;
    }
  }
}
