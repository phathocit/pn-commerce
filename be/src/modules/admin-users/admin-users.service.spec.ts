import { ConflictException } from '@nestjs/common';
import { AdminUsersService } from './admin-users.service';

describe('AdminUsersService account safety', () => {
  let service: AdminUsersService;
  let prisma: any;
  let passwords: any;
  let sessions: any;

  beforeEach(() => {
    prisma = {
      user: { findFirst: jest.fn(), count: jest.fn(), update: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn() },
      role: { findUnique: jest.fn() }, auditLog: { create: jest.fn() },
      $transaction: jest.fn((callback) => callback(prisma)),
    };
    passwords = { hash: jest.fn() };
    sessions = { revokeAll: jest.fn().mockResolvedValue(undefined) };
    service = new AdminUsersService(prisma, passwords, sessions);
  });

  it('locks a user, writes an audit record and revokes active sessions', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'customer-1', status: 'ACTIVE', fullName: 'Customer', email: 'customer@example.com' });
    prisma.user.update.mockResolvedValue({ id: 'customer-1', status: 'LOCKED' });
    prisma.auditLog.create.mockResolvedValue({});

    await service.updateStatus('admin-1', 'customers', 'customer-1', 'LOCKED');

    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'customer-1' }, data: { status: 'LOCKED' }, select: expect.any(Object) });
    expect(prisma.auditLog.create).toHaveBeenCalled();
    expect(sessions.revokeAll).toHaveBeenCalledWith('customer-1');
  });

  it('prevents an Admin from locking their own account', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'admin-1', status: 'ACTIVE', fullName: 'Admin', email: 'admin@example.com' });

    await expect(service.updateStatus('admin-1', 'admins', 'admin-1', 'LOCKED')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(sessions.revokeAll).not.toHaveBeenCalled();
  });

  it('prevents locking the last active Admin', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'admin-2', status: 'ACTIVE', fullName: 'Admin', email: 'admin@example.com' });
    prisma.user.count.mockResolvedValue(1);

    await expect(service.updateStatus('admin-1', 'admins', 'admin-2', 'LOCKED')).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(sessions.revokeAll).not.toHaveBeenCalled();
  });
});
