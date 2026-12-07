import { Prisma } from 'generated/prisma/client';

export async function releaseCouponUsage(tx: Prisma.TransactionClient, orderId: string) {
  const usage = await tx.couponUsage.findUnique({ where: { orderId } });
  if (!usage || usage.status !== 'USED') return;
  const released = await tx.couponUsage.updateMany({ where: { id: usage.id, status: 'USED' }, data: { status: 'RELEASED', releasedAt: new Date() } });
  if (released.count) await tx.coupon.update({ where: { id: usage.couponId }, data: { usedCount: { decrement: 1 } } });
}
