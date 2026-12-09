import type { Prisma } from '@prisma/client';

export const buyerPaymentSelect = {
  id: true,
  status: true,
  amount: true,
  createdAt: true,
} satisfies Prisma.PaymentSelect;
