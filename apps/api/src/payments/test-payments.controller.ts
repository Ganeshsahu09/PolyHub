import { BadRequestException, Body, Controller, ForbiddenException, NotFoundException, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsString, IsNotEmpty } from 'class-validator';
import { PaymentStatus, OrderStatus, Prisma, Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { buyerPaymentSelect } from './buyer-payment-select';
import { canUseSimulatedPayments } from '../orders/manufacturing-payment';
import { fulfillmentTransaction } from '../orders/fulfillment-transaction';

class TestPaymentDto {
  @IsString()
  @IsNotEmpty()
  orderId!: string;

  @IsIn(['UPI', 'DEBIT_CARD', 'CREDIT_CARD'])
  method!: 'UPI' | 'DEBIT_CARD' | 'CREDIT_CARD';
}

@Controller('payments/test')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.BUYER)
export class TestPaymentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  async simulate(@Req() req: any, @Body() dto: TestPaymentDto) {
    const remote = req.socket?.remoteAddress;
    if (!canUseSimulatedPayments(remote, true)) {
      throw new ForbiddenException('Test payments are only available in explicitly enabled local development.');
    }
    return fulfillmentTransaction(this.prisma, async tx => {
      const [locked] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "orders" WHERE id = ${dto.orderId} AND "buyerId" = ${req.user.userId} FOR UPDATE`;
      if (!locked) throw new NotFoundException('Order not found');
      const order = await tx.order.findUniqueOrThrow({
        where: { id: locked.id },
        select: { isDemo: true, status: true, estimatedCost: true, quote: { select: { totalPaise: true } },
          payment: { select: buyerPaymentSelect } },
      });
      if (!canUseSimulatedPayments(remote, order.isDemo)) {
        throw new ForbiddenException('Simulated payments are unavailable for this order.');
      }
      if (order.payment?.status === PaymentStatus.SIMULATED_PAID) return order.payment;
      if (order.payment) throw new BadRequestException('A payment already exists for this order.');
      if (order.status !== OrderStatus.PENDING) throw new BadRequestException('Only pending orders can be simulated.');
      const amount = order.quote ? new Prisma.Decimal(order.quote.totalPaise).div(100) : order.estimatedCost;
      if (amount == null || amount.lt(0)) throw new BadRequestException('Invalid order amount.');
      return tx.payment.create({
        data: { orderId: locked.id, stripePaymentIntentId: 'test_' + dto.method + '_' + randomUUID(),
          amount, platformFee: 0, designerPayout: 0, printerPayout: 0, status: PaymentStatus.SIMULATED_PAID },
        select: buyerPaymentSelect,
      });
    });
  }
}
