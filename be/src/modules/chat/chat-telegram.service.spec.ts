import { ChatTelegramService } from './chat-telegram.service';

describe('ChatTelegramService transport selection', () => {
  const storedSettings = {
    enabled: true,
    mode: 'LONG_POLLING',
    groupChatId: '-100123',
    botTokenCiphertext: 'token', botTokenIv: 'iv', botTokenAuthTag: 'tag',
    webhookSecretCiphertext: 'secret', webhookSecretIv: 'iv', webhookSecretAuthTag: 'tag',
  };

  it('restores the saved transport instead of deriving it from NODE_ENV', async () => {
    const prisma = { chatTelegramSettings: { findUnique: jest.fn().mockResolvedValue(storedSettings) } };
    const config = { get: jest.fn().mockReturnValue('production') };
    const service = new ChatTelegramService(prisma as never, {} as never, config as never);
    jest.spyOn(service as never, 'decrypt').mockImplementation(({ ciphertext }: { ciphertext: string }) => ciphertext);
    const startRuntime = jest.spyOn(service as never, 'startRuntime').mockResolvedValue(undefined);

    await service.onModuleInit();

    expect(startRuntime).toHaveBeenCalledWith(expect.objectContaining({ mode: 'LONG_POLLING', groupChatId: '-100123' }));
  });

  it('keeps the legacy environment default before an admin chooses a mode', async () => {
    const prisma = { chatTelegramSettings: { findUnique: jest.fn().mockResolvedValue({ ...storedSettings, mode: null }) } };
    const config = { get: jest.fn().mockReturnValue('production') };
    const service = new ChatTelegramService(prisma as never, {} as never, config as never);
    jest.spyOn(service as never, 'decrypt').mockImplementation(({ ciphertext }: { ciphertext: string }) => ciphertext);
    const startRuntime = jest.spyOn(service as never, 'startRuntime').mockResolvedValue(undefined);

    await service.onModuleInit();

    expect(startRuntime).toHaveBeenCalledWith(expect.objectContaining({ mode: 'WEBHOOK' }));
  });

  it('saves an explicit mode and applies it to the active bot', async () => {
    const upsert = jest.fn().mockResolvedValue({});
    const prisma = {
      chatTelegramSettings: {
        findUnique: jest.fn().mockResolvedValue(storedSettings),
      },
      $transaction: jest.fn((callback: (tx: { chatTelegramSettings: { upsert: jest.Mock } }) => unknown) =>
        callback({ chatTelegramSettings: { upsert } })),
    };
    const config = { get: jest.fn().mockReturnValue('production') };
    const service = new ChatTelegramService(prisma as never, {} as never, config as never);
    jest.spyOn(service as never, 'decrypt').mockImplementation(({ ciphertext }: { ciphertext: string }) => ciphertext);
    jest.spyOn(service as never, 'encrypt').mockReturnValue({ ciphertext: 'cipher', iv: 'iv', authTag: 'tag' });
    jest.spyOn(service as never, 'validateBotAndGroup').mockResolvedValue({
      bot: { id: 1, username: 'bot', first_name: 'Bot' },
      chat: { id: -100123 },
    });
    const startRuntime = jest.spyOn(service as never, 'startRuntime').mockResolvedValue(undefined);
    jest.spyOn(service, 'adminSettings').mockResolvedValue({} as never);

    await service.saveAdminSettings('admin', { groupChatId: '-100123', mode: 'LONG_POLLING' });

    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ mode: 'LONG_POLLING' }),
    }));
    expect(startRuntime).toHaveBeenCalledWith(expect.objectContaining({ mode: 'LONG_POLLING' }));
  });
});
