import { Test, TestingModule } from '@nestjs/testing';
import { MailController } from './mail.controller';
import { MailService } from './mail.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { TooManyRequestsAppException } from '../../common/exceptions/app.exception';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('MailController', () => {
  let controller: MailController;
  const sendConsultationRequest = jest.fn();
  const evalRateLimit = jest.fn();
  const createConsultationRequest = jest.fn();
  const updateConsultationRequest = jest.fn();
  const recordForAdmins = jest.fn();
  const publishDedupeKey = jest.fn();
  const httpRequest = { ip: '127.0.0.1', headers: {} } as never;

  beforeEach(async () => {
    jest.clearAllMocks();
    evalRateLimit.mockResolvedValue([1, 3600]);
    createConsultationRequest.mockResolvedValue({ id: 'consultation-1', name: 'Nguyen Van A', phone: '0901234567', serviceName: 'Thi công mạng' });
    updateConsultationRequest.mockResolvedValue({});
    sendConsultationRequest.mockResolvedValue(undefined);
    recordForAdmins.mockResolvedValue(1);
    publishDedupeKey.mockResolvedValue(undefined);
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MailController],
      providers: [
        { provide: MailService, useValue: { sendConsultationRequest } },
        {
          provide: RedisService,
          useValue: { getClient: () => ({ eval: evalRateLimit }) },
        },
        { provide: PrismaService, useValue: { consultationRequest: { create: createConsultationRequest, update: updateConsultationRequest }, $transaction: (callback: (tx: object) => unknown) => callback({}) } },
        { provide: NotificationsService, useValue: { recordForAdmins, publishDedupeKey } },
      ],
    }).compile();

    controller = module.get<MailController>(MailController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('sends a valid consultation request by email', async () => {
    const request = {
      name: 'Nguyen Van A',
      email: 'a@example.com',
      phone: '0901234567',
      company: 'VNX',
      serviceName: 'Thi công mạng',
      needs: 'Thi công mạng cho văn phòng mới',
    };

    await expect(controller.sendConsultationRequest(request, httpRequest)).resolves.toMatchObject({ accepted: true, requestId: 'consultation-1', emailSent: true });
    expect(createConsultationRequest).toHaveBeenCalledWith({ data: expect.objectContaining({ email: request.email, serviceName: request.serviceName }) });
    expect(sendConsultationRequest).toHaveBeenCalledWith(request);
    expect(updateConsultationRequest).toHaveBeenCalledWith({ where: { id: 'consultation-1' }, data: expect.objectContaining({ emailStatus: 'SENT' }) });
    expect(recordForAdmins).toHaveBeenCalledWith({}, expect.objectContaining({ type: 'CONSULTATION_REQUEST' }));
  });

  it('keeps the consultation request when its notification email fails', async () => {
    sendConsultationRequest.mockRejectedValueOnce(new Error('SMTP unavailable'));
    await expect(controller.sendConsultationRequest({
      name: 'Nguyen Van A', email: 'a@example.com', phone: '0901234567',
      serviceName: 'Thi công mạng', needs: 'Thi công mạng cho văn phòng mới',
    }, httpRequest)).resolves.toMatchObject({ accepted: true, requestId: 'consultation-1', emailSent: false });
    expect(createConsultationRequest).toHaveBeenCalledTimes(1);
    expect(updateConsultationRequest).toHaveBeenCalledWith({ where: { id: 'consultation-1' }, data: expect.objectContaining({ emailStatus: 'FAILED', emailError: 'SMTP unavailable' }) });
  });

  it('limits repeated requests from the same email', async () => {
    evalRateLimit.mockResolvedValue([0, 900]);

    await expect(
      controller.sendConsultationRequest({
        name: 'Nguyen Van A',
        email: 'a@example.com',
        phone: '0901234567',
        serviceName: 'Thi công mạng',
        needs: 'Thi công mạng cho văn phòng mới',
      }, httpRequest),
    ).rejects.toBeInstanceOf(TooManyRequestsAppException);
    expect(sendConsultationRequest).not.toHaveBeenCalled();
  });
});
