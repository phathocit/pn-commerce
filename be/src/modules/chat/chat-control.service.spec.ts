import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ChatService } from './chat.service';

describe('Chat control and assignment', () => {
  function fixture() {
    const state: Record<string, any> = {
      id: 'conversation-1', status: 'OPEN', controlMode: 'AI_ACTIVE',
      assignmentStatus: 'WAITING', assignedAdminId: null, pendingAssigneeId: null,
      controlVersion: 3, waitingSince: new Date(),
    };
    let tail = Promise.resolve();
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      chatConversation: {
        findUnique: jest.fn(async () => ({ ...state })),
        update: jest.fn(async ({ data }: { data: Record<string, any> }) => {
          Object.assign(state, data);
          if (data.controlVersion?.increment) state.controlVersion += data.controlVersion.increment;
          if (data.controlVersion?.increment) delete state.controlVersion;
          return { ...state };
        }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    tx.chatConversation.update.mockImplementation(async ({ data }: { data: Record<string, any> }) => {
      const next = { ...data };
      if (next.controlVersion?.increment) {
        state.controlVersion += next.controlVersion.increment;
        delete next.controlVersion;
      }
      Object.assign(state, next);
      return { ...state };
    });
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'admin-b' }) },
      $transaction: jest.fn(async (callback: (transaction: typeof tx) => unknown) => {
        const previous = tail;
        let release!: () => void;
        tail = new Promise<void>((resolve) => { release = resolve; });
        await previous;
        try { return await callback(tx); } finally { release(); }
      }),
    };
    const notifications = { recordForAdmin: jest.fn().mockResolvedValue(1), publishDedupeKey: jest.fn().mockResolvedValue(undefined) };
    const service = new ChatService(prisma as never, {} as never, {} as never, notifications as never);
    return { service, prisma, tx, state };
  }

  it('allows only one simultaneous admin claim to succeed', async () => {
    const { service, tx, state } = fixture();
    const results = await Promise.allSettled([
      service.claimConversation('conversation-1', 'admin-a'),
      service.claimConversation('conversation-1', 'admin-b'),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const failure = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect(failure.reason).toBeInstanceOf(ConflictException);
    expect(state.assignmentStatus).toBe('ASSIGNED');
    expect(['admin-a', 'admin-b']).toContain(state.assignedAdminId);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('keeps AI Assist restricted to the assigned admin', async () => {
    const { service, state, tx } = fixture();
    state.controlMode = 'AI_ASSIST';
    state.assignmentStatus = 'ASSIGNED';
    state.assignedAdminId = 'admin-owner';
    await expect(service.setControlMode('conversation-1', 'admin-other', 'AI_ASSIST')).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.chatConversation.update).not.toHaveBeenCalled();
  });

  it('supports the approved owner toggle between AI Assist and AI Active', async () => {
    const { service, state } = fixture();
    state.controlMode = 'AI_ASSIST';
    state.assignmentStatus = 'ASSIGNED';
    state.assignedAdminId = 'admin-a';
    await service.setControlMode('conversation-1', 'admin-a', 'AI_ACTIVE');
    expect(state.controlMode).toBe('AI_ACTIVE');
    expect(state.assignmentStatus).toBe('UNASSIGNED');
    await service.setControlMode('conversation-1', 'admin-a', 'AI_ASSIST');
    expect(state.controlMode).toBe('AI_ASSIST');
    expect(state.assignedAdminId).toBe('admin-a');
  });

  it('keeps A assigned until B accepts the transfer request', async () => {
    const { service, state } = fixture();
    state.controlMode = 'AI_ASSIST';
    state.assignmentStatus = 'ASSIGNED';
    state.assignedAdminId = 'admin-a';
    await service.requestTransfer('conversation-1', 'admin-a', 'admin-b');
    expect(state.assignedAdminId).toBe('admin-a');
    expect(state.pendingAssigneeId).toBe('admin-b');
    await expect(service.acceptTransfer('conversation-1', 'admin-c')).rejects.toBeInstanceOf(ForbiddenException);
    expect(state.assignedAdminId).toBe('admin-a');
    await service.acceptTransfer('conversation-1', 'admin-b');
    expect(state.assignedAdminId).toBe('admin-b');
    expect(state.pendingAssigneeId).toBeNull();
  });
});
