import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { MailService } from './mail.service';

const statuses = ['NEW', 'IN_PROGRESS', 'CONTACTED', 'COMPLETED', 'NOT_QUALIFIED'] as const;
type ConsultationStatus = (typeof statuses)[number];
const serviceFilters: Record<string, string> = {
  'thi-cong-mang': 'Thi công mạng',
  'luu-tru-du-lieu': 'Lưu trữ dữ liệu',
  'bao-mat-he-thong': 'Bảo mật hệ thống',
  'chu-ky-so-token': 'Chữ ký số Token',
  'hoa-don-dien-tu': 'Hóa đơn điện tử',
  'camera-an-ninh': 'Camera an ninh',
  other: 'Dịch vụ khác',
  general: 'Tư vấn chung',
};

@Injectable()
export class ConsultationAdminService {
  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  async list(query: { page?: string; limit?: string; q?: string; status?: string; serviceSlug?: string; dateFrom?: string; dateTo?: string }) {
    const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit ?? '20', 10) || 20));
    if (query.status && !statuses.includes(query.status as ConsultationStatus)) throw new BadRequestException('Trạng thái yêu cầu tư vấn không hợp lệ.');
    if (query.serviceSlug && !Object.hasOwn(serviceFilters, query.serviceSlug)) throw new BadRequestException('Loại dịch vụ không hợp lệ.');
    const parseDate = (value?: string, endOfDay = false) => {
      if (!value) return undefined;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Ngày lọc yêu cầu tư vấn không hợp lệ.');
      const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+07:00`);
      const calendarDate = new Date(`${value}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime()) || Number.isNaN(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== value) {
        throw new BadRequestException('Ngày lọc yêu cầu tư vấn không hợp lệ.');
      }
      return date;
    };
    const dateFrom = parseDate(query.dateFrom);
    const dateTo = parseDate(query.dateTo, true);
    if (dateFrom && dateTo && dateFrom > dateTo) throw new BadRequestException('Ngày bắt đầu không được sau ngày kết thúc.');
    const q = query.q?.trim();
    const serviceName = query.serviceSlug ? serviceFilters[query.serviceSlug] : undefined;
    const where = {
      ...(query.status ? { status: query.status as ConsultationStatus } : {}),
      ...(dateFrom || dateTo ? { createdAt: { ...(dateFrom ? { gte: dateFrom } : {}), ...(dateTo ? { lte: dateTo } : {}) } } : {}),
      ...(query.serviceSlug ? { OR: query.serviceSlug === 'general'
        ? [{ serviceSlug: null, serviceName }]
        : [{ serviceSlug: query.serviceSlug }, { serviceSlug: null, serviceName }] } : {}),
      ...(q ? { AND: [{ OR: [
        { name: { contains: q, mode: 'insensitive' as const } },
        { email: { contains: q, mode: 'insensitive' as const } },
        { phone: { contains: q } },
        { company: { contains: q, mode: 'insensitive' as const } },
        { serviceName: { contains: q, mode: 'insensitive' as const } },
        { needs: { contains: q, mode: 'insensitive' as const } },
      ] }] } : {}),
    };
    const [items, total, statusCounts] = await Promise.all([
      this.prisma.consultationRequest.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.consultationRequest.count({ where }),
      this.prisma.consultationRequest.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }, statusCounts: Object.fromEntries(statusCounts.map(({ status, _count }) => [status, _count._all])) };
  }

  async get(id: string) {
    const request = await this.prisma.consultationRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException('Không tìm thấy yêu cầu tư vấn.');
    return request;
  }

  async update(id: string, adminId: string, input: { status?: string; internalNote?: string | null }) {
    const current = await this.get(id);
    if (input.status !== undefined && !statuses.includes(input.status as ConsultationStatus)) throw new BadRequestException('Trạng thái yêu cầu tư vấn không hợp lệ.');
    if (input.internalNote !== undefined && input.internalNote !== null && (typeof input.internalNote !== 'string' || input.internalNote.length > 4000)) {
      throw new BadRequestException('Ghi chú nội bộ tối đa 4.000 ký tự.');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.consultationRequest.update({
        where: { id }, data: {
          ...(input.status ? { status: input.status as ConsultationStatus } : {}),
          ...(input.internalNote !== undefined ? { internalNote: input.internalNote?.trim() || null } : {}),
          updatedByAdminId: adminId,
        },
      });
      await tx.auditLog.create({ data: {
        userId: adminId, action: 'CONSULTATION_UPDATED', resourceType: 'CONSULTATION', resourceId: id,
        before: { service: current.serviceName, status: current.status, emailStatus: current.emailStatus,
          internalNotePresent: Boolean(current.internalNote) },
        after: { service: updated.serviceName, status: updated.status, emailStatus: updated.emailStatus,
          internalNoteUpdated: input.internalNote !== undefined, internalNotePresent: Boolean(updated.internalNote) },
      } });
      return updated;
    });
  }

  async retryEmail(id: string) {
    const request = await this.get(id);
    if (request.emailStatus !== 'FAILED') {
      throw new BadRequestException(request.emailStatus === 'SENT' ? 'Email thông báo đã được gửi.' : 'Email đang ở trạng thái chờ xử lý.');
    }
    const claimed = await this.prisma.consultationRequest.updateMany({
      where: { id, emailStatus: 'FAILED' },
      data: { emailStatus: 'PENDING', emailError: null, lastEmailAttemptAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('Email vừa được xử lý. Hãy tải lại trước khi thử lại.');
    try {
      await this.mail.sendConsultationRequest({
        name: request.name, email: request.email, phone: request.phone, company: request.company ?? undefined,
        serviceName: request.serviceName, needs: request.needs,
      });
      return this.prisma.consultationRequest.update({ where: { id }, data: { emailStatus: 'SENT', emailSentAt: new Date(), emailError: null } });
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : 'Không gửi được email thông báo.';
      await this.prisma.consultationRequest.update({ where: { id }, data: { emailStatus: 'FAILED', emailError: message } });
      throw new BadRequestException('Yêu cầu vẫn được lưu nhưng email thông báo chưa gửi được. Có thể thử lại sau.');
    }
  }
}
