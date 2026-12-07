import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserStatus } from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { PasswordService } from 'src/infrastructure/security/password.service';
import { AuthSessionService } from 'src/modules/auth/service/auth-session.service';

const userSelect = { id: true, fullName: true, email: true, phone: true, avatar: true, status: true, emailVerifiedAt: true, lastLoginAt: true, createdAt: true, updatedAt: true } as const;

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService, private readonly passwords: PasswordService, private readonly sessions: AuthSessionService) {}

  private pagination(query: { page?: string; limit?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    return { page, limit };
  }

  private statusFilter(value?: string): UserStatus | undefined {
    if (!value) return undefined;
    if (Object.values(UserStatus).includes(value as UserStatus)) return value as UserStatus;
    throw new BadRequestException('Trạng thái tài khoản không hợp lệ.');
  }

  private dateRange(fromDate?: string, toDate?: string): Prisma.DateTimeFilter | undefined {
    const parseDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Ngày lọc không hợp lệ.');
      const calendarDate = new Date(`${value}T00:00:00.000Z`);
      if (Number.isNaN(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== value) throw new BadRequestException('Ngày lọc không hợp lệ.');
      return new Date(`${value}T00:00:00.000+07:00`);
    };
    if (!fromDate && !toDate) return undefined;
    const from = fromDate ? parseDate(fromDate) : undefined;
    const to = toDate ? parseDate(toDate) : undefined;
    if (from && to && from > to) throw new BadRequestException('Ngày bắt đầu không được sau ngày kết thúc.');
    if (to) to.setUTCDate(to.getUTCDate() + 1);
    return { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) };
  }

  private async list(roleName: 'CUSTOMER' | 'ADMIN', query: { page?: string; limit?: string; q?: string; status?: string; fromDate?: string; toDate?: string }) {
    const { page, limit } = this.pagination(query);
    const q = query.q?.trim().slice(0, 120);
    const status = this.statusFilter(query.status);
    const createdAt = roleName === 'CUSTOMER' ? this.dateRange(query.fromDate, query.toDate) : undefined;
    const where: Prisma.UserWhereInput = { deletedAt: null, role: { roleName }, ...(status ? { status } : {}), ...(createdAt ? { createdAt } : {}), ...(q ? { OR: [
      { fullName: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }, { phone: { contains: q, mode: 'insensitive' } },
    ] } : {}) };
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({ where, select: { ...userSelect, passwordHash: true, _count: { select: { orders: true } }, orders: { select: { id: true, orderCode: true, status: true, totalAmount: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 }, identities: { select: { provider: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.user.count({ where }),
    ]);
    const totals = users.length ? await this.prisma.order.groupBy({ by: ['userId'], where: { userId: { in: users.map((user) => user.id) } }, _sum: { totalAmount: true } }) : [];
    const totalByUser = new Map(totals.map((row) => [row.userId, Number(row._sum.totalAmount ?? 0)]));
    const [active, inactive, locked] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null, role: { roleName }, status: 'ACTIVE' } }),
      this.prisma.user.count({ where: { deletedAt: null, role: { roleName }, status: 'INACTIVE' } }),
      this.prisma.user.count({ where: { deletedAt: null, role: { roleName }, status: 'LOCKED' } }),
    ]);
    return { data: users.map(({ identities, passwordHash, ...user }) => ({ ...user, totalSpent: totalByUser.get(user.id) ?? 0, loginMethods: [ ...(passwordHash ? ['EMAIL'] : []), ...identities.map((identity) => identity.provider) ] })), meta: { page, limit, total, totalPages: Math.ceil(total / limit), summary: { total, active, inactive, locked } } };
  }

  listCustomers(query: { page?: string; limit?: string; q?: string; status?: string; fromDate?: string; toDate?: string }) { return this.list('CUSTOMER', query); }
  listAdmins(query: { page?: string; limit?: string; q?: string; status?: string }) { return this.list('ADMIN', query); }

  async customerDetail(id: string) {
    const customer = await this.prisma.user.findFirst({ where: { id, deletedAt: null, role: { roleName: 'CUSTOMER' } }, select: {
      ...userSelect, passwordHash: true, addresses: { orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }] }, identities: { select: { provider: true, providerEmail: true, createdAt: true } },
      orders: { select: { id: true, orderCode: true, status: true, subtotal: true, totalAmount: true, createdAt: true, payment: { select: { method: true, status: true } }, shipment: { select: { provider: true, status: true, externalId: true } }, _count: { select: { items: true } } }, orderBy: { createdAt: 'desc' }, take: 30 },
    } });
    if (!customer) throw new NotFoundException('Không tìm thấy khách hàng.');
    const aggregate = await this.prisma.order.aggregate({ where: { userId: id }, _count: { _all: true }, _sum: { totalAmount: true } });
    const { passwordHash, ...safeCustomer } = customer;
    return { ...safeCustomer, hasPassword: Boolean(passwordHash), orderSummary: { count: aggregate._count._all, totalSpent: Number(aggregate._sum.totalAmount ?? 0) } };
  }

  async createAdmin(actorId: string, input: { fullName?: string; email?: string; phone?: string; password?: string }) {
    const fullName = input.fullName?.trim();
    const email = input.email?.trim().toLowerCase();
    const phone = input.phone?.trim().replace(/[\s().-]/g, '') || null;
    const password = input.password;
    if (!fullName || fullName.length < 2 || fullName.length > 100 || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 8 || password.length > 128 || (phone && !/^\+?[0-9]{8,20}$/.test(phone)))
      throw new BadRequestException('Họ tên, email, mật khẩu (8–128 ký tự) hoặc số điện thoại chưa hợp lệ.');
    const role = await this.prisma.role.findUnique({ where: { roleName: 'ADMIN' }, select: { id: true } });
    if (!role) throw new ConflictException('Chưa có vai trò ADMIN trong hệ thống.');
    const passwordHash = await this.passwords.hash(password);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({ data: { roleId: role.id, fullName, email, phone, passwordHash, status: 'ACTIVE' }, select: userSelect });
        await tx.auditLog.create({ data: { userId: actorId, action: 'ADMIN_ACCOUNT_CREATED', resourceType: 'USER', resourceId: created.id, after: { fullName, email, role: 'ADMIN', status: 'ACTIVE' } } });
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('Email hoặc số điện thoại đã được sử dụng.');
      throw error;
    }
  }

  async updateStatus(actorId: string, kind: 'customers' | 'admins', id: string, value?: string) {
    const status = this.statusFilter(value);
    if (!status) throw new BadRequestException('Cần chọn trạng thái tài khoản.');
    const roleName = kind === 'admins' ? 'ADMIN' : 'CUSTOMER';
    const updated = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findFirst({ where: { id, deletedAt: null, role: { roleName } }, select: { id: true, status: true, fullName: true, email: true } });
      if (!target) throw new NotFoundException('Không tìm thấy tài khoản.');
      if (target.id === actorId && status !== 'ACTIVE') throw new ConflictException('Không thể khóa hoặc vô hiệu hóa tài khoản Admin đang đăng nhập.');
      if (roleName === 'ADMIN' && target.status === 'ACTIVE' && status !== 'ACTIVE') {
        const activeAdmins = await tx.user.count({ where: { deletedAt: null, status: 'ACTIVE', role: { roleName: 'ADMIN' } } });
        if (activeAdmins <= 1) throw new ConflictException('Không thể khóa Admin cuối cùng đang hoạt động.');
      }
      const updated = await tx.user.update({ where: { id }, data: { status }, select: userSelect });
      await tx.auditLog.create({ data: { userId: actorId, action: 'USER_STATUS_UPDATED', resourceType: 'USER', resourceId: id,
        before: { status: target.status, role: roleName }, after: { status, role: roleName } } });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (status !== 'ACTIVE') await this.sessions.revokeAll(id);
    return updated;
  }
}
