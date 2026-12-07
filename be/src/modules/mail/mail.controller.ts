import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { ErrorCode } from '../../common/constants/error-code.constant';
import { TooManyRequestsAppException } from '../../common/exceptions/app.exception';
import { ConsultationRequestDto } from './consultation-request.dto';
import { MailService } from './mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { getClientIp } from '../../common/utils/client-ip.util';

@Controller('mail')
export class MailController {
  private readonly logger = new Logger(MailController.name);

  constructor(
    private readonly mailService: MailService,
    private readonly redisService: RedisService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Post('consultation')
  @HttpCode(HttpStatus.ACCEPTED)
  async sendConsultationRequest(
    @Body() dto: ConsultationRequestDto,
    @Req() request: Request,
  ) {
    const client = this.redisService.getClient();
    const ipHash = createHash('sha256').update(getClientIp(request)).digest('hex');
    const rateLimitScript = `
      local limits = { tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4]) }
      local retryAfter = 0
      for i = 1, 3 do
        local count = tonumber(redis.call('GET', KEYS[i]) or '0')
        if count >= limits[i] then
          retryAfter = math.max(retryAfter, math.max(1, redis.call('TTL', KEYS[i])))
        end
      end
      if retryAfter > 0 then return { 0, retryAfter } end
      for i = 1, 3 do
        local count = redis.call('INCR', KEYS[i])
        if count == 1 then redis.call('EXPIRE', KEYS[i], ARGV[1]) end
      end
      return { 1, 0 }
    `;
    const [allowed, retryAfter] = (await client.eval(
      rateLimitScript,
      3,
      `mail:consultation:rate-limit:email:${createHash('sha256').update(dto.email.trim().toLowerCase()).digest('hex')}`,
      `mail:consultation:rate-limit:ip:${ipHash}`,
      'mail:consultation:rate-limit:global',
      '3600',
      '3',
      '10',
      '300',
    )) as [number, number];

    if (Number(allowed) !== 1) {
      throw new TooManyRequestsAppException(
        ErrorCode.SYS_TOO_MANY_REQUESTS,
        Math.max(1, Number(retryAfter)),
      );
    }

    const consultation = await this.prisma.consultationRequest.create({
      data: {
        name: dto.name, email: dto.email, phone: dto.phone, company: dto.company || null,
        serviceSlug: dto.serviceSlug || null, serviceName: dto.serviceName, needs: dto.needs,
        lastEmailAttemptAt: new Date(),
      },
    });

    const dedupeKey = `consultation:${consultation.id}:new`;
    try {
      const created = await this.prisma.$transaction((tx) => this.notifications.recordForAdmins(tx, {
        type: 'CONSULTATION_REQUEST', title: 'Yêu cầu tư vấn mới',
        body: `${consultation.name} · ${consultation.serviceName} · ${consultation.phone}`,
        href: `/admin/consultations?id=${encodeURIComponent(consultation.id)}`, dedupeKey,
      }));
      if (created) void this.notifications.publishDedupeKey(dedupeKey).catch(() => undefined);
    } catch {
      this.logger.warn(`Could not notify admins about consultation ${consultation.id}`);
    }

    let emailSent = false;
    try {
      await this.mailService.sendConsultationRequest(dto);
      await this.prisma.consultationRequest.update({ where: { id: consultation.id }, data: { emailStatus: 'SENT', emailSentAt: new Date(), emailError: null } });
      emailSent = true;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : 'Không gửi được email thông báo.';
      await this.prisma.consultationRequest.update({ where: { id: consultation.id }, data: { emailStatus: 'FAILED', emailError: message } });
      this.logger.error(`Consultation ${consultation.id} was saved but its notification email failed`);
    }

    return { accepted: true, requestId: consultation.id, emailSent };
  }
}
