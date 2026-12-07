import { type CallHandler, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { PrismaService } from 'src/infrastructure/database/prisma.service';
import { AdminAuditInterceptor } from './admin-audit.interceptor';

type AuditCreateInput = { data: { action: string; [key: string]: unknown } };

const createAuditMock = () => {
  let recorded: AuditCreateInput | undefined;
  const create = jest.fn((input: AuditCreateInput) => {
    recorded = input;
    return Promise.resolve({});
  });
  return { create, recorded: () => recorded };
};

describe('AdminAuditInterceptor', () => {
  const makeContext = (method: string, originalUrl: string) =>
    ({
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          originalUrl,
          params: {},
          body: {},
          ip: '127.0.0.1',
          headers: {},
          user: { userId: 'admin-id', role: 'ADMIN' },
        }),
      }),
      getHandler: () => jest.fn(),
      getClass: () => jest.fn(),
    }) as unknown as ExecutionContext;

  it.each([
    '/api/v1/logistics/admin/ghn/provinces',
    '/api/v1/logistics/admin/ghn/wards?provinceId=79',
  ])('does not audit GHN lookup endpoint %s', async (url) => {
    const auditLog = createAuditMock();
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['ADMIN']),
    };
    const interceptor = new AdminAuditInterceptor(
      { auditLog } as unknown as PrismaService,
      reflector as unknown as Reflector,
    );
    const next = { handle: () => of({ success: true }) } as CallHandler;

    await lastValueFrom(interceptor.intercept(makeContext('POST', url), next));

    expect(auditLog.create).not.toHaveBeenCalled();
  });

  it('continues auditing admin mutations', async () => {
    const auditLog = createAuditMock();
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['ADMIN']),
    };
    const interceptor = new AdminAuditInterceptor(
      { auditLog } as unknown as PrismaService,
      reflector as unknown as Reflector,
    );
    const next = { handle: () => of({ success: true }) } as CallHandler;

    await lastValueFrom(
      interceptor.intercept(makeContext('POST', '/api/v1/admin/brands'), next),
    );

    expect(auditLog.create).toHaveBeenCalled();
    expect(auditLog.recorded()?.data.action).toBe('ADMIN_BRAND_POST');
    expect(auditLog.recorded()?.data.after).toEqual(expect.objectContaining({ operation: 'Tạo thương hiệu' }));
  });

  it('classifies integration settings separately and records a clear operation', async () => {
    const auditLog = createAuditMock();
    const interceptor = new AdminAuditInterceptor(
      { auditLog } as unknown as PrismaService,
      { getAllAndOverride: jest.fn().mockReturnValue(['ADMIN']) } as unknown as Reflector,
    );

    await lastValueFrom(interceptor.intercept(makeContext('PATCH', '/api/v1/logistics/admin/ahamove'), { handle: () => of({ success: true }) } as CallHandler));

    expect(auditLog.recorded()?.data).toEqual(expect.objectContaining({ action: 'ADMIN_SETTINGS_PATCH', resourceType: 'SETTINGS' }));
    expect(auditLog.recorded()?.data.after).toEqual(expect.objectContaining({ operation: 'Cập nhật cấu hình AhaMove' }));
  });

  it('does not write audit rows for shipping quote requests', async () => {
    const auditLog = createAuditMock();
    const interceptor = new AdminAuditInterceptor(
      { auditLog } as unknown as PrismaService,
      { getAllAndOverride: jest.fn().mockReturnValue(['ADMIN']) } as unknown as Reflector,
    );

    await lastValueFrom(interceptor.intercept(makeContext('POST', '/api/v1/admin/orders/order-123/shipping-confirmation/quotes'), { handle: () => of({ success: true }) } as CallHandler));

    expect(auditLog.create).not.toHaveBeenCalled();
  });
});
