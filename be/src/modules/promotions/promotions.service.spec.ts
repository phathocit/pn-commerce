import { PromotionsService } from './promotions.service';
import { PrismaService } from 'src/infrastructure/database/prisma.service';

describe('PromotionsService.updateDiscountCampaign', () => {
  it('rejects a daily-window schedule when neither the request nor stored campaign has valid times', async () => {
    const prisma = {
      productDiscountCampaign: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'campaign-1', name: 'Sale', discountType: 'PERCENTAGE', discountValue: 10,
          scheduleType: 'DATE_RANGE', startAt: new Date('2026-10-26T17:00:00.000Z'),
          endAt: new Date('2026-10-28T17:00:00.000Z'), dailyStartMinute: null,
          dailyEndMinute: null, status: 'ACTIVE', discounts: [],
        }),
      },
    } as unknown as PrismaService;
    const service = new PromotionsService(prisma);

    await expect(service.updateDiscountCampaign('campaign-1', { scheduleType: 'DAILY_WINDOW' }, 'admin-1'))
      .rejects.toMatchObject({ errors: [expect.objectContaining({ message: 'Khung giờ mỗi ngày chưa hợp lệ.' })] });
  });
});
