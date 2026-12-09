import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AdminAuditAction, ModelStatus, OrderStatus, PaymentStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { fulfillmentTransaction } from '../orders/fulfillment-transaction';
import { verificationListSelect, verificationScope } from '../printers/printer-verification.service';
import { writeAdminAudit } from './admin-audit';
import {
  AccountStateDto, AdminAuditDto, AdminModelsDto, AdminOrdersDto, AdminPageDto, AdminUsersDto,
  AdminVerificationDto, DecideDisputeDto,
} from './dto/admin.dto';

const person = { id: true, name: true } as const;
const roles = { select: { role: true } } as const;
const payment = { amount: true, status: true, platformFee: true, designerPayout: true, printerPayout: true, createdAt: true } as const;
const resolution = { decision: true, reason: true, createdAt: true, actor: { select: person } } as const;
const orderListSelect = {
  id: true, quantity: true, status: true, createdAt: true, updatedAt: true, estimatedCost: true, finalCost: true, isDemo: true,
  model: { select: { id: true, title: true } },
  buyer: { select: person },
  payment: { select: payment },
  quote: { select: { totalPaise: true } },
  fulfillmentQuote: { select: { totalPaise: true } },
  disputeResolution: { select: resolution },
  printJob: { select: { id: true, printerId: true, failureReason: true, qualityResult: true } },
} satisfies Prisma.OrderSelect;
const quoteSelect = {
  id: true, material: true, quantity: true, scalePercent: true, totalPaise: true, designerPayoutPaise: true,
  printerPayoutPaise: true, platformFeePaise: true, snapshot: true,
  printer: { select: { user: { select: person } } },
} satisfies Prisma.ManufacturingQuoteSelect;
const pricingLines = [
  'partMaterial', 'supportMaterial', 'waste', 'electricity', 'machine', 'labour', 'designerRoyalty', 'platformCommission', 'delivery',
];
const newest = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
const contains = (search: string) => ({ contains: search, mode: 'insensitive' as const });
const windowFor = (query: AdminPageDto) => ({ skip: (query.page - 1) * query.pageSize, take: query.pageSize });

function object(value: Prisma.JsonValue | undefined): Prisma.JsonObject {
  return value != null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
function quoteSummary(quote: Prisma.ManufacturingQuoteGetPayload<{ select: typeof quoteSelect }> | null) {
  if (!quote) return null;
  const { snapshot, ...financials } = quote;
  const calculation = object(object(snapshot).calculation);
  const lines = object(calculation.lines);
  const breakdown = Object.fromEntries(pricingLines.flatMap(key => {
    const amount = lines[key];
    return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0 ? [[key, amount]] : [];
  }));
  return { ...financials, lines: breakdown };
}

@Injectable()
export class AdminService {
  constructor(private prisma: PrismaService) {}

  private async page<T>(query: AdminPageDto, rows: Prisma.PrismaPromise<T[]>, count: Prisma.PrismaPromise<number>) {
    const [items, total] = await this.prisma.$transaction([rows, count], { isolationLevel: 'RepeatableRead' });
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  listAllModels(query: AdminModelsDto) {
    const where: Prisma.Model3DWhereInput = {
      status: query.status,
      ...(query.search ? { OR: [
        { title: contains(query.search) }, { category: contains(query.search) },
        { designer: { user: { name: contains(query.search) } } },
      ] } : {}),
    };
    return this.page(query, this.prisma.model3D.findMany({
      where, ...windowFor(query), orderBy: [...newest],
      select: {
        id: true, title: true, category: true, priceBase: true, status: true,
        designer: { select: { user: { select: { name: true } } } },
        _count: { select: { orders: true } },
      },
    }), this.prisma.model3D.count({ where }));
  }

  setModelFlag(actorId: string, modelId: string, action: 'flag' | 'unflag', reason: string) {
    return fulfillmentTransaction(this.prisma, async tx => {
      const model = await tx.model3D.findUnique({
        where: { id: modelId }, select: { status: true, moderationPreviousStatus: true },
      });
      if (!model) throw new NotFoundException('Model not found');
      if (action === 'flag' && model.status !== ModelStatus.LIVE && model.status !== ModelStatus.DRAFT) {
        throw new ConflictException('Only live or draft models can be flagged');
      }
      if (action === 'unflag' && model.status !== ModelStatus.FLAGGED) {
        throw new ConflictException('This model is not flagged');
      }
      const restore = model.moderationPreviousStatus === ModelStatus.LIVE ? ModelStatus.LIVE : ModelStatus.DRAFT;
      const status = action === 'flag' ? ModelStatus.FLAGGED : restore;
      const updated = await tx.model3D.update({
        where: { id: modelId, status: model.status },
        data: { status, moderationPreviousStatus: action === 'flag' ? model.status : null },
        select: { id: true, status: true },
      });
      await writeAdminAudit(tx, {
        actorId, action: action === 'flag' ? 'MODEL_FLAGGED' : 'MODEL_UNFLAGGED', targetType: 'model',
        targetId: modelId, reason, details: { before: model.status, after: updated.status },
      });
      return updated;
    });
  }

  listOrders(query: AdminOrdersDto) {
    const where: Prisma.OrderWhereInput = {
      status: query.dispute ? OrderStatus.DISPUTED : query.status,
      ...(query.payment ? { payment: { is: { status: query.payment } } } : {}),
      ...(query.dispute ? { disputeResolution: query.dispute === 'OPEN' ? { is: null } : { isNot: null } } : {}),
      ...(query.search ? { OR: [
        { id: contains(query.search) }, { model: { title: contains(query.search) } }, { buyer: { name: contains(query.search) } },
      ] } : {}),
    };
    return this.page(query, this.prisma.order.findMany({
      where, ...windowFor(query), select: orderListSelect, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    }), this.prisma.order.count({ where }));
  }

  listDisputedOrders(query: AdminOrdersDto) {
    return this.listOrders({ ...query, status: OrderStatus.DISPUTED });
  }

  async getOrder(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: {
        ...orderListSelect,
        deliveredAt: true,
        estimatedPrintTimeMin: true,
        quote: { select: quoteSelect },
        fulfillmentQuote: { select: quoteSelect },
        quoteRevisions: {
          orderBy: { revision: 'asc' },
          select: {
            revision: true, acceptedAt: true, previousTotalPaise: true, adjustmentPaise: true, simulated: true,
            quote: { select: quoteSelect },
          },
        },
        printJob: { select: {
          id: true, assignedAt: true, acceptedAt: true, startedAt: true, completedAt: true,
          inspectedAt: true, qualityResult: true, inspectionNotes: true, failureReason: true, packagedAt: true,
          printer: { select: { user: { select: person } } },
          shipment: { select: { courierName: true, trackingNumber: true, dispatchedAt: true } },
        } },
        declinedAssignments: {
          orderBy: { declinedAt: 'asc' },
          select: { assignedAt: true, declinedAt: true, printer: { select: { user: { select: person } } } },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    const { quote, fulfillmentQuote, quoteRevisions, ...summary } = order;
    return {
      ...summary, quote: quoteSummary(quote), fulfillmentQuote: quoteSummary(fulfillmentQuote),
      quoteRevisions: quoteRevisions.map(({ quote: revisionQuote, ...revision }) => ({ ...revision, quote: quoteSummary(revisionQuote) })),
    };
  }

  decideDispute(actorId: string, orderId: string, dto: DecideDisputeDto) {
    return fulfillmentTransaction(this.prisma, async tx => {
      const order = await tx.order.findUnique({
        where: { id: orderId }, select: { status: true, disputeResolution: { select: { orderId: true } } },
      });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status !== OrderStatus.DISPUTED) throw new BadRequestException('This order is not disputed');
      if (order.disputeResolution) throw new ConflictException('This dispute already has a documented decision');
      const recorded = await tx.orderDisputeResolution.create({
        data: { orderId, actorId, decision: dto.decision, reason: dto.reason }, select: resolution,
      });
      await writeAdminAudit(tx, {
        actorId, action: 'DISPUTE_DECIDED', targetType: 'order', targetId: orderId, reason: dto.reason,
        details: { decision: dto.decision },
      });
      return recorded;
    });
  }

  listAllUsers(query: AdminUsersDto) {
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { roles: { some: { role: query.role } } } : {}),
      ...(query.state ? { suspendedAt: query.state === 'ACTIVE' ? null : { not: null } } : {}),
      ...(query.search ? { OR: [{ name: contains(query.search) }, { email: contains(query.search) }] } : {}),
    };
    return this.page(query, this.prisma.user.findMany({
      where, ...windowFor(query), orderBy: [...newest],
      select: { ...person, email: true, roles, suspendedAt: true, createdAt: true, demoKey: true },
    }), this.prisma.user.count({ where }));
  }

  setAccountState(actorId: string, userId: string, dto: AccountStateDto) {
    return fulfillmentTransaction(this.prisma, async tx => {
      const account = await tx.user.findUnique({ where: { id: userId }, select: { suspendedAt: true, roles } });
      if (!account) throw new NotFoundException('Account not found');
      if (account.roles.some(entry => entry.role === Role.ADMIN)) {
        throw new BadRequestException('Administrator accounts cannot be suspended or reactivated here');
      }
      const suspend = dto.action === 'suspend';
      if (suspend === Boolean(account.suspendedAt)) throw new ConflictException('The account already has this status');
      const updated = await tx.user.update({
        where: { id: userId, suspendedAt: account.suspendedAt },
        data: { suspendedAt: suspend ? new Date() : null, sessionVersion: { increment: 1 } },
        select: { ...person, suspendedAt: true },
      });
      await writeAdminAudit(tx, {
        actorId, action: suspend ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
        targetType: 'user', targetId: userId, reason: dto.reason,
      });
      return updated;
    });
  }

  listVerification(query: AdminVerificationDto) {
    const where: Prisma.PrinterVerificationRequestWhereInput = {
      status: query.status,
      ...(query.search ? { printer: { user: { name: contains(query.search) } } } : {}),
    };
    return this.page(query, this.prisma.printerVerificationRequest.findMany({
      where, ...windowFor(query), orderBy: [...newest],
      select: {
        ...verificationListSelect,
        printer: { select: { isVerified: true, user: { select: { ...person, suspendedAt: true } } } },
        reviewer: { select: person },
      },
    }), this.prisma.printerVerificationRequest.count({ where }));
  }

  async verifiedPrinters(query: AdminPageDto) {
    const where: Prisma.PrinterProfileWhereInput = {
      isVerified: true,
      ...(query.search ? { OR: [
        { printerModel: contains(query.search) }, { user: { name: contains(query.search) } },
      ] } : {}),
    };
    const page = await this.page(query, this.prisma.printerProfile.findMany({
      where, ...windowFor(query), orderBy: { userId: 'asc' },
      include: { user: { select: { ...person, suspendedAt: true } } },
    }), this.prisma.printerProfile.count({ where }));
    return {
      ...page, items: page.items.map(printer => ({
        id: printer.userId, owner: printer.user, scope: verificationScope(printer),
        serviceRadiusKm: printer.serviceRadiusKm, maxActiveJobs: printer.maxActiveJobs,
      })),
    };
  }

  auditLog(query: AdminAuditDto) {
    const where: Prisma.AdminAuditLogWhereInput = {
      action: query.action,
      ...(query.search ? { OR: [
        { targetId: contains(query.search) }, { actor: { name: contains(query.search) } },
      ] } : {}),
    };
    return this.page(query, this.prisma.adminAuditLog.findMany({
      where, ...windowFor(query), orderBy: [...newest],
      select: { id: true, action: true, targetType: true, targetId: true, reason: true, details: true, createdAt: true, actor: { select: person } },
    }), this.prisma.adminAuditLog.count({ where }));
  }

  async analytics() {
    const roleGroups = this.prisma.userRole.groupBy({ by: ['role'], _count: { _all: true } });
    const modelGroups = this.prisma.model3D.groupBy({ by: ['status'], _count: { _all: true } });
    const orderGroups = this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } });
    const [users, suspended, roleCounts, modelCounts, orders, jobs, declined, failed, outcomes, payments, simulated, pendingVerification, undecidedDisputes] =
      await this.prisma.$transaction([
        this.prisma.user.count(),
        this.prisma.user.count({ where: { suspendedAt: { not: null } } }),
        roleGroups,
        modelGroups,
        orderGroups,
        this.prisma.printJob.count(),
        this.prisma.declinedPrintAssignment.count(),
        this.prisma.printJob.count({ where: { failureReason: { not: null } } }),
        this.prisma.printJobOutcome.aggregate({
          where: { printJob: { order: { payment: { is: { status: PaymentStatus.PAID } } } } },
          _count: { actualTimeMin: true },
          _avg: { actualTimeMin: true, predictedTimeMin: true },
        }),
        this.prisma.payment.aggregate({
          where: { status: PaymentStatus.PAID }, _count: { _all: true },
          _sum: { amount: true, platformFee: true, designerPayout: true, printerPayout: true },
        }),
        this.prisma.payment.aggregate({
          where: { status: PaymentStatus.SIMULATED_PAID }, _count: { _all: true }, _sum: { amount: true },
        }),
        this.prisma.printerVerificationRequest.count({ where: { status: 'PENDING' } }),
        this.prisma.order.count({ where: { status: 'DISPUTED', disputeResolution: { is: null } } }),
      ], { isolationLevel: 'RepeatableRead' });
    return {
      users, suspended,
      roles: Object.fromEntries(roleCounts.map(row => [row.role, row._count._all])),
      models: Object.fromEntries(modelCounts.map(row => [row.status, row._count._all])),
      orders: Object.fromEntries(orders.map(row => [row.status, row._count._all])),
      jobs, declined, failed,
      measuredJobs: outcomes._count.actualTimeMin,
      averageActualMinutes: outcomes._avg.actualTimeMin,
      averagePredictedMinutes: outcomes._avg.predictedTimeMin,
      realPayments: { count: payments._count._all, ...payments._sum },
      simulatedPayments: { count: simulated._count._all, ...simulated._sum },
      pendingVerification, undecidedDisputes,
    };
  }
}
