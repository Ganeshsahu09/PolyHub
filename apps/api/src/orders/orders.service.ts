import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { AcceptQuoteDto, AcceptReplacementQuoteDto, ReplacementLocationDto, ReplacementPrinterDto } from '../manufacturing/manufacturing.dto';
import { acceptedQuoteSelect, ManufacturingService } from '../manufacturing/manufacturing.service';
import { orderEligibility, orderMatchingInclude, requiredPrinterId } from '../matching/order-eligibility';
import { assessPrinter, matchingPrinterSelect } from '../matching/printer-eligibility';
import { requireManufacturingPayment } from './manufacturing-payment';
import { buyerPaymentSelect } from '../payments/buyer-payment-select';
import { fulfillmentTransaction } from './fulfillment-transaction';

@Injectable()
export class OrdersService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    private manufacturing: ManufacturingService,
  ) {}

  async create(buyerId: string, dto: AcceptQuoteDto, demoKey?: string) {
    const { order, created } = await this.manufacturing.acceptQuote(buyerId, dto, demoKey);
    if (created && !order.isDemo) {
      const buyer = await this.prisma.user.findUnique({ where: { id: buyerId }, select: { email: true } });
      if (buyer) void this.notifications.orderPlaced(buyer.email, order.id);
    }
    return order;
  }

  async listForBuyer(buyerId: string) {
    return this.prisma.order.findMany({
      where: { buyerId },
      orderBy: { createdAt: 'desc' },
      include: {
        model: true, payment: { select: buyerPaymentSelect }, printJob: { include: { shipment: true } },
        quote: { select: acceptedQuoteSelect }, _count: { select: { declinedAssignments: true } },
        fulfillmentQuote: { select: acceptedQuoteSelect }, quoteRevisions: { orderBy: { revision: 'asc' } },
      },
    });
  }

  async findOne(id: string, buyerId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        model: true, payment: { select: buyerPaymentSelect }, printJob: { include: { shipment: true } },
        quote: { select: acceptedQuoteSelect }, _count: { select: { declinedAssignments: true } },
        fulfillmentQuote: { select: acceptedQuoteSelect }, quoteRevisions: { orderBy: { revision: 'asc' } },
      },
    });
    if (!order || order.buyerId !== buyerId) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  async cancel(id: string, buyerId: string) {
    const order = await this.findOne(id, buyerId);
    if (order.status !== OrderStatus.PENDING) {
      throw new BadRequestException('Only pending orders can be cancelled');
    }
    if (order.payment && order.payment.status !== PaymentStatus.SIMULATED_PAID) {
      throw new BadRequestException('Payment exists; contact support before cancelling');
    }
    const changed = await this.prisma.order.updateMany({
      where: { id, status: OrderStatus.PENDING, OR: [{ payment: null }, { payment: { is: { status: PaymentStatus.SIMULATED_PAID } } }] },
      data: { status: OrderStatus.CANCELLED },
    });
    if (changed.count !== 1) throw new BadRequestException('Order changed; refresh and try again');
    return this.findOne(id, buyerId);
  }

  async assignPrinter(orderId: string, buyerId: string, printerId: string, remote?: string) {
    const printJob = await fulfillmentTransaction(this.prisma, async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: orderMatchingInclude,
      });
      if (!order || order.buyerId !== buyerId) throw new NotFoundException('Order not found');
      if (order.status !== OrderStatus.PENDING) throw new BadRequestException('Order is not awaiting a printer match');
      requireManufacturingPayment(order.payment?.status, remote, order.isDemo);
      const required = requiredPrinterId(order);
      if (required && printerId !== required) throw new BadRequestException('Accept a replacement quote before changing printers');
      const printer = await tx.printerProfile.findUnique({ where: { userId: printerId }, select: matchingPrinterSelect });
      if (!printer) throw new BadRequestException('Selected printer is unavailable');
      const eligibility = assessPrinter(printer, orderEligibility(order));
      if (eligibility.unavailable.length) throw new BadRequestException(eligibility.unavailable.join(' '));
      const changed = await tx.order.updateMany({ where: { id: orderId, status: OrderStatus.PENDING }, data: { status: OrderStatus.MATCHED } });
      if (changed.count !== 1) throw new BadRequestException('Order status changed. Refresh and try again.');
      return tx.printJob.create({ data: { orderId, printerId, assignedAt: new Date() } });
    });
    const buyer = await this.prisma.user.findUnique({ where: { id: buyerId } });
    if (buyer && !buyer.demoKey) this.notifications.orderMatched(buyer.email, orderId);
    return printJob;
  }

  replacementQuote(orderId: string, buyerId: string, dto: ReplacementPrinterDto, remote?: string) {
    return this.manufacturing.issueReplacement(buyerId, orderId, dto, remote);
  }

  replacementOptions(orderId: string, buyerId: string, dto: ReplacementLocationDto, remote?: string) {
    return this.manufacturing.compareReplacement(buyerId, orderId, dto, remote);
  }

  acceptReplacement(orderId: string, buyerId: string, dto: AcceptReplacementQuoteDto, remote?: string) {
    return this.manufacturing.acceptReplacement(buyerId, orderId, dto, remote);
  }

  async confirmDelivery(orderId: string, buyerId: string, remote?: string) {
    return fulfillmentTransaction(this.prisma, async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId, buyerId },
        select: { status: true, isDemo: true, payment: { select: { status: true } } },
      });
      if (!order) throw new NotFoundException('Order not found');
      requireManufacturingPayment(order.payment?.status, remote, order.isDemo);
      if (order.status !== OrderStatus.SHIPPED) {
        throw new BadRequestException('Order must be dispatched before delivery can be confirmed');
      }
      return tx.order.update({
        where: { id: orderId, buyerId, status: OrderStatus.SHIPPED },
        data: { status: OrderStatus.DELIVERED, deliveredAt: new Date() },
      });
    });
  }
}
