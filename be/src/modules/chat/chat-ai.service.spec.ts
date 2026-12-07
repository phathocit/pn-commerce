import { ChatAiService } from './chat-ai.service';

describe('ChatAiService control version checks', () => {
  afterEach(() => jest.restoreAllMocks());

  it('does not persist an AI reply after a human control change', async () => {
    const trigger = {
      id: 'customer-message-1', conversationId: 'conversation-1', source: 'WEB_CUSTOMER', visibility: 'CUSTOMER',
      conversation: {
        status: 'OPEN', controlMode: 'AI_ACTIVE', controlVersion: 4, lastAiTriggerMessageId: null, shoppingContext: null,
        messages: [{ id: 'customer-message-1', source: 'WEB_CUSTOMER', content: 'Cần tư vấn laptop' }],
      },
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      chatConversation: { findUnique: jest.fn().mockResolvedValue({ status: 'OPEN', controlMode: 'AI_ASSIST', controlVersion: 5, lastAiTriggerMessageId: null }) },
      chatMessage: { findFirst: jest.fn(), create: jest.fn() },
    };
    const prisma = { chatMessage: { findUnique: jest.fn().mockResolvedValue(trigger) }, $transaction: jest.fn((callback: (transaction: any) => unknown) => callback(tx)) };
    const service = new ChatAiService(
      prisma as never,
      { get: jest.fn().mockReturnValue('http://localhost') } as never,
      { aiRuntimeSettings: jest.fn().mockResolvedValue({ enabled: true, provider: 'openrouter', apiKey: 'not-a-real-key', model: 'test/model' }) } as never,
      {} as never,
    );
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'Gợi ý trả lời' } }] }),
    } as Response);

    await expect(service.replyToCustomerMessage(trigger.id)).resolves.toBeNull();
    expect(tx.chatMessage.create).not.toHaveBeenCalled();
    expect(tx.chatMessage.findFirst).not.toHaveBeenCalled();
  });
});
