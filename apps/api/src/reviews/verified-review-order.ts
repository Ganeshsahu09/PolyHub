import { OrderStatus, PaymentStatus, Prisma } from '@prisma/client';

export const verifiedReviewOrder = {
  isDemo: false,
  status: OrderStatus.DELIVERED,
  payment: { is: { status: PaymentStatus.PAID } },
} satisfies Prisma.OrderWhereInput;
