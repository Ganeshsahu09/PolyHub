import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { distanceKm, readCoordinates } from '../matching/distance-km';
import { NotificationsService } from '../notifications/notifications.service';
import { UpdatePrinterProfileDto } from './dto/update-printer-profile.dto';
import { OrderStatus, PaymentStatus, Prisma, QualityInspectionResult } from '@prisma/client';
import { requireManufacturingPayment } from '../orders/manufacturing-payment';
import { fulfillmentTransaction } from '../orders/fulfillment-transaction';
import { DispatchJobDto, RecordInspectionDto } from './dto/fulfillment.dto';
import { UpdateJobStatusDto } from './dto/update-job-status.dto';
import { quoteDestination, quoteDimensions, quotePrintMinutes } from '../matching/order-eligibility';
import { isDeepStrictEqual } from 'node:util';
import { revokeVerification, verificationScope } from './printer-verification.service';

@Injectable()
export class PrintersService {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  async getMyProfile(userId: string) {
    const profile = await this.prisma.printerProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Printer profile not found');
    return profile;
  }

  async updateMyProfile(userId: string, dto: UpdatePrinterProfileDto) {
    if ((dto.latitude === undefined) !== (dto.longitude === undefined) ||
        (dto.latitude === null) !== (dto.longitude === null)) {
      throw new BadRequestException('Supply both service coordinates together');
    }
    if (dto.acceptingOrders === null) throw new BadRequestException('Availability must be true or false');
    return fulfillmentTransaction(this.prisma, async tx => {
      const before = await tx.printerProfile.findUnique({ where: { userId } });
      const profile = await tx.printerProfile.upsert({
        where: { userId }, update: dto, create: { userId, ...dto },
      });
      if (before?.isVerified && !isDeepStrictEqual(verificationScope(before), verificationScope(profile))) {
        const approved = await tx.printerVerificationRequest.findFirst({
          where: { printerId: userId, status: 'APPROVED' }, select: { id: true },
        });
        if (approved) {
          await revokeVerification(tx, userId, userId, 'Verified printer specifications or service location changed', 'VERIFICATION_INVALIDATED');
          return { ...profile, isVerified: false };
        }
      }
      return profile;
    });
  }

  async findEligiblePrinters(params: { material: string; requiredVolumeMm3?: number }) {
    return this.prisma.printerProfile.findMany({
      where: {
        isVerified: true,
        user: { suspendedAt: null, demoKey: null },
        materialsSupported: { has: params.material },
      },
    });
  }

  async listMyJobs(printerId: string) {
    const [jobs, declined] = await this.prisma.$transaction([
      this.prisma.printJob.findMany({
        where: { printerId },
        include: {
          printer: { select: { latitude: true, longitude: true } },
          shipment: true,
          order: {
            select: {
              id: true,
              status: true,
              quantity: true,
              estimatedPrintTimeMin: true,
              shippingAddress: true,
              deliveredAt: true,
              model: { select: { id: true, title: true, thumbnailKey: true } },
              payment: { select: { status: true, printerPayout: true } },
              variant: { select: { material: true } },
              quote: { select: { material: true, infillPercent: true, layerMicrons: true, scalePercent: true, snapshot: true } },
              fulfillmentQuote: { select: { material: true, infillPercent: true, layerMicrons: true, scalePercent: true, snapshot: true } },
              buyer: { select: { name: true } },
            },
          },
        },
        orderBy: [{ assignedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      }),
      this.prisma.declinedPrintAssignment.findMany({
        where: { printerId },
        include: {
          order: {
            select: {
              id: true,
              quantity: true,
              model: { select: { id: true, title: true, thumbnailKey: true } },
              payment: { select: { status: true } },
            },
          },
        },
        orderBy: { declinedAt: 'desc' },
      }),
    ], { isolationLevel: 'RepeatableRead' });
    const current = jobs.map(({ printer, order, ...job }) => {
      const { shippingAddress, quote: originalQuote, fulfillmentQuote, ...visibleOrder } = order;
      const quote = fulfillmentQuote ?? originalQuote;
      const { latitude, longitude } = (quote && quoteDestination(quote.snapshot)) ?? readCoordinates(shippingAddress);
      const distance = distanceKm(printer.latitude, printer.longitude, latitude, longitude);
      return {
        ...job,
        order: {
          ...visibleOrder,
          estimatedPrintTimeMin: (quote && quotePrintMinutes(quote.snapshot)) ?? visibleOrder.estimatedPrintTimeMin,
          quote: quote ? {
            material: quote.material, infillPercent: quote.infillPercent, layerMicrons: quote.layerMicrons,
            scalePercent: quote.scalePercent, dimensions: quoteDimensions(quote.snapshot),
          } : null,
        },
        distanceKm: distance == null ? null : Math.round(distance),
      };
    });
    return [...current, ...declined];
  }

  async updateJobStatus(
    jobId: string,
    printerId: string,
    dto: UpdateJobStatusDto,
    remote?: string,
  ) {
    return fulfillmentTransaction(this.prisma, async (tx) => {
      const job = await this.getAssignedJob(tx, jobId, printerId, remote);
      const { action, failureReason } = dto;
      const status = job.order.status;
      const now = new Date();
      const unaccepted = status === OrderStatus.MATCHED && !job.acceptedAt && !job.startedAt &&
        !job.completedAt && !job.inspectedAt && !job.packagedAt && !job.failureReason;
      if (failureReason !== undefined && action !== 'fail') {
        throw new BadRequestException('A failure reason is only valid when reporting a failed print');
      }
      switch (action) {
        case 'accept':
          if (!unaccepted) throw new BadRequestException('Only a pending assignment can be accepted');
          return tx.printJob.update({ where: { id: jobId }, data: { acceptedAt: now } });
        case 'decline':
          if (!unaccepted) throw new BadRequestException('Only an unaccepted assignment can be declined');
          await tx.order.update({ where: { id: job.orderId }, data: { status: OrderStatus.PENDING } });
          await tx.declinedPrintAssignment.create({
            data: {
              id: job.id, orderId: job.orderId, printerId,
              assignedAt: job.assignedAt, declinedAt: now,
            },
          });
          await tx.printJob.delete({ where: { id: jobId } });
          return { declined: true, orderId: job.orderId, declinedAt: now };
        case 'start':
          if (status !== OrderStatus.MATCHED || !job.acceptedAt || job.startedAt || job.completedAt) {
            throw new BadRequestException('Accept the job before starting it');
          }
          await tx.order.update({ where: { id: job.orderId }, data: { status: OrderStatus.PRINTING } });
          return tx.printJob.update({ where: { id: jobId }, data: { startedAt: now } });
        case 'complete': {
          const startedAt = job.startedAt;
          if (status !== OrderStatus.PRINTING || !startedAt || job.completedAt) {
            throw new BadRequestException('Only an in-progress print can be completed');
          }
          await tx.order.update({ where: { id: job.orderId }, data: { status: OrderStatus.PRINT_COMPLETED } });
          if (job.order.payment?.status === PaymentStatus.PAID) {
            const actualTimeMin = Math.round((now.getTime() - startedAt.getTime()) / 60000);
            const quote = job.order.fulfillmentQuote ?? job.order.quote;
            await tx.printJobOutcome.upsert({
              where: { printJobId: jobId },
              create: {
                printJobId: jobId, actualTimeMin, predictedTimeMin: job.order.estimatedPrintTimeMin,
                material: quote?.material ?? job.order.variant?.material ?? 'PLA',
                infillPercent: quote?.infillPercent,
                layerHeightMm: quote ? quote.layerMicrons / 1000 : undefined,
              },
              update: { actualTimeMin },
            });
          }
          return tx.printJob.update({ where: { id: jobId }, data: { completedAt: now } });
        }
        case 'pack':
          if (status !== OrderStatus.QUALITY_PASSED || job.qualityResult !== QualityInspectionResult.PASSED || job.packagedAt) {
            throw new BadRequestException('Record a passed inspection before packaging the order');
          }
          await tx.order.update({ where: { id: job.orderId }, data: { status: OrderStatus.PACKAGED } });
          return tx.printJob.update({ where: { id: jobId }, data: { packagedAt: now } });
        case 'fail':
          if (!job.acceptedAt || job.completedAt || (status !== OrderStatus.MATCHED && status !== OrderStatus.PRINTING)) {
            throw new BadRequestException('Only an accepted or in-progress print can be reported failed');
          }
          await tx.order.update({ where: { id: job.orderId }, data: { status: OrderStatus.DISPUTED } });
          return tx.printJob.update({
            where: { id: jobId },
            data: { failureReason: failureReason?.trim() || 'Reported failed by printer owner' },
          });
      }
    });
  }

  async recordInspection(jobId: string, printerId: string, dto: RecordInspectionDto, remote?: string) {
    return fulfillmentTransaction(this.prisma, async (tx) => {
      const job = await this.getAssignedJob(tx, jobId, printerId, remote);
      if (job.order.status !== OrderStatus.PRINT_COMPLETED || !job.completedAt || job.qualityResult) {
        throw new BadRequestException('Only completed prints awaiting inspection can be inspected');
      }
      const failed = dto.result === QualityInspectionResult.FAILED;
      const reason = dto.failureReason?.trim();
      if (failed && !reason) throw new BadRequestException('Provide a reason for failed inspection');
      if (!failed && reason) throw new BadRequestException('A failure reason is only valid for failed inspection');
      await tx.order.update({
        where: { id: job.orderId },
        data: { status: failed ? OrderStatus.DISPUTED : OrderStatus.QUALITY_PASSED },
      });
      return tx.printJob.update({
        where: { id: jobId },
        data: {
          inspectedAt: new Date(),
          qualityResult: dto.result,
          inspectionNotes: dto.notes?.trim() || null,
          failureReason: failed ? reason : null,
        },
      });
    });
  }

  async getShippingAddress(jobId: string, printerId: string, remote?: string) {
    const job = await this.getAssignedJob(this.prisma, jobId, printerId, remote);
    if (job.order.status !== OrderStatus.PACKAGED || !job.packagedAt) {
      throw new BadRequestException('The shipping address is available while preparing dispatch');
    }
    const address = job.order.shippingAddress;
    if (!address || Array.isArray(address) || typeof address !== 'object') return {};
    const fields = {
      line1: ['line1', 'addressLine1', 'street', 'address'],
      line2: ['line2', 'addressLine2'],
      city: ['city'],
      state: ['state'],
      postalCode: ['postalCode', 'pinCode', 'postcode', 'zip'],
      country: ['country'],
    };
    return Object.fromEntries(Object.entries(fields).flatMap(([field, aliases]) => {
      const value = aliases.map(key => address[key]).find(candidate =>
        typeof candidate === 'string' && candidate.trim() ||
        field === 'postalCode' && typeof candidate === 'number' && Number.isFinite(candidate));
      return value === undefined ? [] : [[field, String(value).trim()]];
    }));
  }

  async dispatch(jobId: string, printerId: string, dto: DispatchJobDto, remote?: string) {
    const { shipment, buyerEmail, orderId } = await fulfillmentTransaction(this.prisma, async (tx) => {
      const job = await this.getAssignedJob(tx, jobId, printerId, remote);
      if (job.order.status !== OrderStatus.PACKAGED || !job.packagedAt || job.qualityResult !== QualityInspectionResult.PASSED) {
        throw new BadRequestException('Package the inspected order before recording dispatch');
      }
      await tx.order.update({ where: { id: job.orderId }, data: { status: OrderStatus.SHIPPED } });
      const shipment = await tx.shipment.create({
        data: {
          printJobId: jobId, courierName: dto.courierName.trim(),
          trackingNumber: dto.trackingNumber.trim(), dispatchedAt: new Date(),
        },
      });
      const buyer = job.order.payment?.status === PaymentStatus.PAID
        ? await tx.user.findUnique({ where: { id: job.order.buyerId }, select: { email: true } })
        : null;
      return { shipment, buyerEmail: buyer?.email, orderId: job.orderId };
    });
    if (buyerEmail) void this.notifications.orderShipped(buyerEmail, orderId);
    return shipment;
  }

  private async getAssignedJob(tx: Prisma.TransactionClient, jobId: string, printerId: string, remote?: string) {
    const job = await tx.printJob.findUnique({
      where: { id: jobId, printerId },
      include: {
        order: {
          include: {
            payment: { select: { status: true } },
            variant: { select: { material: true } },
            quote: { select: { material: true, infillPercent: true, layerMicrons: true } },
            fulfillmentQuote: { select: { material: true, infillPercent: true, layerMicrons: true } },
          },
        },
      },
    });
    if (!job) throw new NotFoundException('Print job not found');
    requireManufacturingPayment(job.order.payment?.status, remote, job.order.isDemo);
    return job;
  }
}
