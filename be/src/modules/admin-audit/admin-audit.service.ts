import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from 'generated/prisma/client';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

function parseVietnamDate(value: string | undefined, inclusiveEnd = false): Date | undefined {
  if (!value) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new BadRequestException('Ngày lọc không hợp lệ.');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new BadRequestException('Ngày lọc không hợp lệ.');
  }
  // Date inputs are local calendar dates. Store boundaries in UTC using Vietnam's UTC+7 offset.
  return new Date(Date.UTC(year, month - 1, day + (inclusiveEnd ? 1 : 0), -7));
}

@Injectable()
export class AdminAuditService {
  private readonly logger = new Logger(AdminAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 15 3 * * *')
  async purgeExpiredLogs(): Promise<void> {
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const { count } = await this.prisma.auditLog.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    if (count > 0) this.logger.log(`Purged ${count} admin audit logs past 90 days`);
  }

  async list(query: { page?: string; limit?: string; q?: string; action?: string; resourceType?: string; fromDate?: string; toDate?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const q = query.q?.trim().slice(0, 120);
    const action = query.action?.trim().slice(0, 80);
    const resourceType = query.resourceType?.trim().toUpperCase();
    const fromDate = parseVietnamDate(query.fromDate);
    const untilDate = parseVietnamDate(query.toDate, true);
    if (query.fromDate && query.toDate && query.fromDate > query.toDate) {
      throw new BadRequestException('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
    }
    if (resourceType && !['USER', 'ORDER', 'SHIPMENT', 'PRODUCT', 'PRODUCT_REVIEW', 'POST', 'POST_CATEGORY', 'POST_TAG', 'CATEGORY', 'BRAND', 'PRODUCT_TYPE', 'SPECIFICATION', 'CONSULTATION', 'CHAT', 'NOTIFICATION', 'INVENTORY', 'SETTINGS', 'OTHER'].includes(resourceType)) {
      throw new BadRequestException('Nhóm dữ liệu nhật ký không hợp lệ.');
    }
    const where: Prisma.AuditLogWhereInput = {
      ...(action ? { action } : {}), ...(resourceType ? { resourceType } : {}),
      ...(fromDate || untilDate ? { createdAt: { ...(fromDate ? { gte: fromDate } : {}), ...(untilDate ? { lt: untilDate } : {}) } } : {}),
      ...(q ? { OR: [
        { action: { contains: q, mode: 'insensitive' } }, { resourceType: { contains: q, mode: 'insensitive' } },
        { resourceId: { contains: q, mode: 'insensitive' } }, { user: { is: { fullName: { contains: q, mode: 'insensitive' } } } },
        { user: { is: { email: { contains: q, mode: 'insensitive' } } } },
      ] } : {}),
    };
    const [rows, total, actionGroups] = await Promise.all([
      this.prisma.auditLog.findMany({ where, select: { id: true, action: true, resourceType: true, resourceId: true, before: true, after: true, ip: true, createdAt: true, user: { select: { id: true, fullName: true, email: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.groupBy({ by: ['action'], _count: { _all: true }, orderBy: { action: 'asc' } }),
    ]);
    return { data: rows, meta: { page, limit, total, totalPages: Math.ceil(total / limit), actions: actionGroups.map((group) => ({ action: group.action, count: group._count._all })) } };
  }
}
