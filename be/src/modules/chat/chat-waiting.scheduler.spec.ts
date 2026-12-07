import { ChatWaitingScheduler } from './chat-waiting.scheduler';

describe('ChatWaitingScheduler', () => {
  it('escalates an unclaimed conversation after five minutes', async () => {
    const waitingSince = new Date(Date.now() - 6 * 60_000);
    const tx = { chatConversation: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    const prisma = {
      chatConversation: { findMany: jest.fn().mockResolvedValue([{ id: 'conversation-1', waitingSince, guestName: null, customer: { fullName: 'Customer' } }]) },
      $transaction: jest.fn((callback: (transaction: any) => unknown) => callback(tx)),
    };
    const notifications = {
      recordForAdmins: jest.fn().mockResolvedValue(1),
      publishDedupeKey: jest.fn().mockResolvedValue(undefined),
    };
    const scheduler = new ChatWaitingScheduler(prisma as never, notifications as never);

    await scheduler.alertLongWaitingChats();

    expect(prisma.chatConversation.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ assignmentStatus: 'WAITING', waitAlertedAt: null }) }));
    expect(tx.chatConversation.updateMany).toHaveBeenCalledTimes(1);
    expect(notifications.recordForAdmins).toHaveBeenCalledWith(tx, expect.objectContaining({ type: 'CHAT_WAITING', dedupeKey: expect.stringContaining('chat:waiting:conversation-1:') }));
    expect(notifications.publishDedupeKey).toHaveBeenCalledTimes(1);
  });

  it('does not send a duplicate notification after another scheduler instance claimed the alert', async () => {
    const waitingSince = new Date(Date.now() - 8 * 60_000);
    const tx = { chatConversation: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) } };
    const prisma = {
      chatConversation: { findMany: jest.fn().mockResolvedValue([{ id: 'conversation-1', waitingSince, guestName: null, customer: null }]) },
      $transaction: jest.fn((callback: (transaction: any) => unknown) => callback(tx)),
    };
    const notifications = { recordForAdmins: jest.fn(), publishDedupeKey: jest.fn() };
    await new ChatWaitingScheduler(prisma as never, notifications as never).alertLongWaitingChats();
    expect(notifications.recordForAdmins).not.toHaveBeenCalled();
    expect(notifications.publishDedupeKey).not.toHaveBeenCalled();
  });
});
