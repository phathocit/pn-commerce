import { ChatGateway } from './chat.gateway';

describe('ChatGateway', () => {
  function createGateway() {
    const customerEmit = jest.fn();
    const adminEmit = jest.fn();
    const gateway = new ChatGateway(
      { verifyAccessToken: jest.fn(async (token: string) => ({ sid: token, sub: token, role: token === 'admin-1' ? 'ADMIN' : 'CUSTOMER' })) } as never,
      { get: jest.fn(async (id: string) => ({ userId: id })) } as never,
      { user: { findFirst: jest.fn(async ({ where }: any) => ({ role: { roleName: where.id === 'admin-1' ? 'ADMIN' : 'CUSTOMER' } })) } } as never,
      {} as never,
      { replyToCustomerMessage: jest.fn() } as never,
      { getClient: () => ({ sadd: jest.fn(), expire: jest.fn(), srem: jest.fn(), scard: jest.fn(), del: jest.fn() }) } as never,
    );
    const sockets: Record<string, object[]> = {
      'chat:admins': [{ id: 'admin-socket', data: { userId: 'admin-1', role: 'ADMIN' }, handshake: { auth: { token: 'admin-1' } } }],
      'chat:customer:customer-1': [{ id: 'customer-socket', data: { userId: 'customer-1', role: 'CUSTOMER' }, handshake: { auth: { token: 'customer-1' } } }],
    };
    gateway.server = {
      in: jest.fn((room: string) => ({ fetchSockets: jest.fn().mockResolvedValue(sockets[room] ?? []), disconnectSockets: jest.fn() })),
      to: jest.fn((room: string | string[]) => ({
        emit: Array.isArray(room) && room.includes('admin-socket') ? adminEmit : customerEmit,
      })),
    } as never;
    return { gateway, customerEmit, adminEmit };
  }

  it('keeps internal Telegram notes out of the customer socket', async () => {
    const { gateway, customerEmit, adminEmit } = createGateway();
    const message = { id: 'internal-1', visibility: 'INTERNAL' };

    gateway.emitMessage('conversation-1', 'customer-1', message);
    await new Promise(setImmediate);

    expect(customerEmit).not.toHaveBeenCalled();
    expect(adminEmit).toHaveBeenCalledWith('chat:message', {
      ...message,
      conversationId: 'conversation-1',
    });
  });

  it('sends customer-visible messages to both customer and Admin sockets', async () => {
    const { gateway, customerEmit, adminEmit } = createGateway();
    const message = { id: 'public-1', visibility: 'CUSTOMER' };

    gateway.emitMessage('conversation-1', 'customer-1', message);
    await new Promise(setImmediate);

    expect(customerEmit).toHaveBeenCalledWith('chat:message', message);
    expect(adminEmit).toHaveBeenCalledWith('chat:message', {
      ...message,
      conversationId: 'conversation-1',
    });
  });

  it('sends guest messages only to the guest session room and Admins', async () => {
    const { gateway, customerEmit, adminEmit } = createGateway();
    const message = { id: 'guest-1', visibility: 'CUSTOMER' };

    gateway.emitGuestMessage('conversation-1', 'hash-1', message);
    await new Promise(setImmediate);

    expect(customerEmit).toHaveBeenCalledWith('chat:message', message);
    expect(adminEmit).toHaveBeenCalledWith('chat:message', {
      ...message,
      conversationId: 'conversation-1',
    });
  });
});
