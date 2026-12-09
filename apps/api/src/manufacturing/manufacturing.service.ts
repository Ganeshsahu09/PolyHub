import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ManufacturingMeasurement, Model3D, ModelStatus, OrderStatus, PaymentStatus, PrinterManufacturingRate, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { writeAdminAudit } from '../admin/admin-audit';
import { fulfillmentTransaction } from '../orders/fulfillment-transaction';
import { PrismaService } from '../prisma/prisma.service';
import {
  AcceptQuoteDto, DesignerRoyaltyDto, ManufacturingMeasurementDto, ManufacturingRateDto,
  AcceptReplacementQuoteDto, MatchRequestDto, QuotePolicyDto, QuoteRequestDto, ReplacementLocationDto, ReplacementPrinterDto,
} from './manufacturing.dto';
import { calculateManufacturingCost, supportsMaterial } from './manufacturing-cost';
import { assessPrinter, deliveryPoint, matchingPrinterSelect, MatchingPrinter, scaledCatalogDimensions } from '../matching/printer-eligibility';
import { effectiveQuote, MatchingOrder, orderEligibility, orderMatchingInclude, quoteDestination } from '../matching/order-eligibility';
import { verifiedReviewOrder } from '../reviews/verified-review-order';
import { rankPrinters } from '../matching/rank-printers';
import { requireManufacturingPayment } from '../orders/manufacturing-payment';
import { demoEnabled, requireDemoImportKey } from '../demo/demo-scope';

const QUOTE_TTL_MS = 15 * 60_000;
const printerIdentity = { userId: true, printerModel: true, user: { select: { name: true } } } as const;

export const acceptedQuoteSelect = {
  id: true,
  printerId: true,
  material: true,
  quantity: true,
  scalePercent: true,
  totalPaise: true,
  infillPercent: true,
  layerMicrons: true,
  printer: { select: printerIdentity },
} satisfies Prisma.ManufacturingQuoteSelect;

function settingsFor(dto: QuoteRequestDto) {
  const { modelId, printerId, material, quantity, infillPercent, layerMicrons } = dto;
  return { modelId, printerId, material, quantity, infillPercent, layerMicrons, scalePercent: dto.scalePercent ?? 100 };
}

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

type PricingModel = Pick<Model3D, 'status' | 'designerRoyaltyPaise' | 'boundingBoxX' | 'boundingBoxY' | 'boundingBoxZ'>;
type PricingPrinter = MatchingPrinter & {
  manufacturingRates: PrinterManufacturingRate[];
  manufacturingMeasurements: ManufacturingMeasurement[];
  scaledManufacturingMeasurements: ManufacturingMeasurement[];
};

function destinationFor(dto: Pick<MatchRequestDto, 'deliveryLatitude' | 'deliveryLongitude'>) {
  return deliveryPoint({ latitude: dto.deliveryLatitude, longitude: dto.deliveryLongitude });
}

const toPaise = (amount: Prisma.Decimal) => amount.mul(100).toNumber();

@Injectable()
export class ManufacturingService {
  constructor(private prisma: PrismaService) {}

  async options(modelId: string, buyerId: string) {
    const model = await this.prisma.model3D.findUnique({
      where: { id: modelId },
      select: { status: true, designerId: true, boundingBoxX: true, boundingBoxY: true, boundingBoxZ: true, demoKey: true },
    });
    if (!model || model.status !== ModelStatus.LIVE) throw new NotFoundException('Model not available for quotation');
    if (model.designerId === buyerId) throw new BadRequestException('You cannot purchase your own listing.');
    const { isDemo, mismatch } = await this.buyerScope(this.prisma, buyerId, model.demoKey);
    if (mismatch) throw new BadRequestException(mismatch);
    const printers = await this.prisma.printerProfile.findMany({
      where: { userId: { not: buyerId }, isVerified: true, user: { suspendedAt: null, demoKey: isDemo ? { not: null } : null } },
      select: {
        ...printerIdentity,
        materialsSupported: true,
        manufacturingMeasurements: {
          where: { modelId, ...(isDemo ? {} : { source: { in: ['MEASURED', 'SLICER'] } }) },
          select: { material: true, infillPercent: true, layerMicrons: true },
        },
        scaledManufacturingMeasurements: {
          where: { modelId, ...(isDemo ? {} : { source: { in: ['MEASURED', 'SLICER'] } }) },
          select: { material: true, infillPercent: true, layerMicrons: true, scalePercent: true },
        },
      },
      orderBy: [{ printerModel: 'asc' }, { userId: 'asc' }],
    });
    return {
      catalogDimensionsMm: [model.boundingBoxX, model.boundingBoxY, model.boundingBoxZ],
      printers: printers.map(({ materialsSupported, manufacturingMeasurements, scaledManufacturingMeasurements, ...printer }) => ({
        ...printer,
        materials: [...new Set(materialsSupported.map(material => material.trim().toUpperCase()).filter(Boolean))],
        settings: [
          ...manufacturingMeasurements.map(item => ({ ...item, scalePercent: 100 })),
          ...scaledManufacturingMeasurements,
        ],
      })),
    };
  }

  rates(printerId: string) {
    return this.prisma.printerManufacturingRate.findMany({ where: { printerId }, orderBy: { material: 'asc' } });
  }

  async saveRate(printerId: string, dto: ManufacturingRateDto) {
    await this.requireSupportedMaterial(printerId, dto.material);
    return this.prisma.printerManufacturingRate.upsert({
      where: { printerId_material: { printerId, material: dto.material } },
      create: { ...dto, printerId },
      update: dto,
    });
  }

  async measurements(printerId: string) {
    const query = {
      where: { printerId },
      include: { model: { select: { title: true } } },
    };
    const [original, scaled] = await this.prisma.$transaction([
      this.prisma.manufacturingMeasurement.findMany(query),
      this.prisma.scaledManufacturingMeasurement.findMany(query),
    ], { isolationLevel: 'RepeatableRead' });
    return [...original.map(item => ({ ...item, scalePercent: 100 })), ...scaled]
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async saveMeasurement(printerId: string, dto: ManufacturingMeasurementDto) {
    await this.requireSupportedMaterial(printerId, dto.material);
    const model = await this.prisma.model3D.findUnique({
      where: { id: dto.modelId }, select: { status: true },
    });
    if (!model || model.status !== ModelStatus.LIVE) throw new NotFoundException('Model not available for measurement');
    const { modelId, material, infillPercent, layerMicrons, scalePercent = 100, ...measurement } = dto;
    const key = { printerId, modelId, material, infillPercent, layerMicrons };
    if (scalePercent !== 100) {
      const scaledKey = { ...key, scalePercent };
      return this.prisma.scaledManufacturingMeasurement.upsert({
        where: { printerId_modelId_material_infillPercent_layerMicrons_scalePercent: scaledKey },
        create: { ...scaledKey, ...measurement },
        update: measurement,
      });
    }
    const saved = await this.prisma.manufacturingMeasurement.upsert({
      where: { printerId_modelId_material_infillPercent_layerMicrons: key },
      create: { ...key, ...measurement },
      update: measurement,
    });
    return { ...saved, scalePercent };
  }

  async saveRoyalty(designerId: string, modelId: string, dto: DesignerRoyaltyDto) {
    const changed = await this.prisma.model3D.updateMany({
      where: { id: modelId, designerId, status: { not: ModelStatus.ARCHIVED } },
      data: { designerRoyaltyPaise: dto.royaltyPaisePerUnit },
    });
    if (!changed.count) throw new NotFoundException('Editable model not found');
    return { modelId, designerRoyaltyPaise: dto.royaltyPaisePerUnit };
  }

  policy() {
    return this.prisma.manufacturingQuotePolicy.findUnique({ where: { id: 1 } });
  }

  savePolicy(actorId: string, { commissionBps, reason }: QuotePolicyDto) {
    return fulfillmentTransaction(this.prisma, async tx => {
      const previous = await tx.manufacturingQuotePolicy.findUnique({ where: { id: 1 } });
      if (previous?.commissionBps === commissionBps) return previous;
      const updated = await tx.manufacturingQuotePolicy.upsert({
        where: { id: 1 },
        create: { id: 1, commissionBps },
        update: { commissionBps },
      });
      await writeAdminAudit(tx, {
        actorId, action: 'COMMISSION_UPDATED', targetType: 'quotePolicy', targetId: '1',
        reason: reason ?? 'Platform commission configuration updated',
        details: { before: previous?.commissionBps ?? null, after: commissionBps },
      });
      return updated;
    });
  }

  issueQuote(buyerId: string, dto: QuoteRequestDto) {
    return fulfillmentTransaction(this.prisma, tx => this.storeQuote(tx, buyerId, dto));
  }

  acceptQuote(buyerId: string, dto: AcceptQuoteDto, demoKey?: string) {
    if (demoKey) requireDemoImportKey(demoKey);
    return fulfillmentTransaction(this.prisma, async tx => {
      const quote = await tx.manufacturingQuote.findUnique({
        where: { id: dto.quoteId, buyerId },
        include: { order: true },
      });
      if (!quote) throw new NotFoundException('Quote not found');
      if (quote.replacementOrderId) throw new ConflictException('This quotation belongs to an existing order');
      if (digest(settingsFor(quote)) !== digest(settingsFor(dto)) ||
          digest(quoteDestination(quote.snapshot)) !== digest(destinationFor(dto))) {
        throw new ConflictException('Your order settings changed. Request a fresh quote.');
      }
      const { line1, line2, city, state, postalCode, country } = dto.shippingAddress;
      const shippingAddress = {
        line1, ...(line2 ? { line2 } : {}), city, ...(state ? { state } : {}), postalCode, country,
      };
      if (quote.order) {
        if (digest(this.addressFields(quote.order.shippingAddress)) !== digest(shippingAddress)) {
          throw new ConflictException('This quote was already accepted with another shipping address.');
        }
        return { order: quote.order, created: false };
      }
      if (quote.expiresAt.getTime() <= Date.now()) throw new ConflictException('This quote expired. Request a fresh quote.');
      const resolved = await this.resolveInputs(tx, dto, buyerId);
      if (!resolved.snapshot || digest(resolved.snapshot) !== quote.fingerprint) {
        throw new ConflictException('The quotation inputs changed. Request a fresh quote.');
      }
      if (quote.expiresAt.getTime() <= Date.now()) throw new ConflictException('This quote expired. Request a fresh quote.');
      const amount = new Prisma.Decimal(quote.totalPaise).div(100);
      const order = await tx.order.create({
        data: {
          buyerId, modelId: quote.modelId, quoteId: quote.id, quantity: quote.quantity, shippingAddress,
          isDemo: resolved.isDemo, demoKey,
          estimatedCost: amount, finalCost: amount,
          estimatedPrintTimeMin: Math.ceil(resolved.snapshot.calculation.quantities.printSeconds / 60),
        },
      });
      return { order, created: true };
    });
  }

  private async requireSupportedMaterial(printerId: string, material: string) {
    const printer = await this.prisma.printerProfile.findUnique({
      where: { userId: printerId }, select: { materialsSupported: true },
    });
    if (!printer) throw new NotFoundException('Printer profile not found');
    if (!supportsMaterial(printer.materialsSupported, material)) {
      throw new BadRequestException('Add this material to your printer profile first');
    }
  }

  private addressFields(value: Prisma.JsonValue) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const { line1, line2, city, state, postalCode, country } = value;
    return { line1, ...(line2 ? { line2 } : {}), city, ...(state ? { state } : {}), postalCode, country };
  }

  async compare(dto: MatchRequestDto, buyerId: string, existingOrder?: Pick<MatchingOrder, 'id'>) {
    return this.prisma.$transaction(async tx => {
      const { model, policy, printers, isDemo, mismatch } = await this.pricingContext(tx, dto, buyerId, {
        isVerified: true, user: { suspendedAt: null },
      });
      if (!model || model.status !== ModelStatus.LIVE) throw new NotFoundException('Model not available for quotation');
      if (!existingOrder && model.designerId === buyerId) throw new BadRequestException('You cannot purchase your own listing.');
      if (mismatch) throw new BadRequestException(mismatch);
      const reviews = await tx.review.findMany({
        where: {
          targetType: 'printer',
          order: {
            ...verifiedReviewOrder,
            printJob: { is: { printerId: { in: printers.map(printer => printer.userId) } } },
          },
        },
        select: { rating: true, order: { select: { printJob: { select: { printerId: true } } } } },
      });
      const ratings = new Map<string, { sum: number; count: number }>();
      for (const review of reviews) {
        const id = review.order.printJob?.printerId;
        if (!id) continue;
        const previous = ratings.get(id) ?? { sum: 0, count: 0 };
        ratings.set(id, { sum: previous.sum + review.rating, count: previous.count + 1 });
      }
      const rows = printers.map(printer => {
        const result = this.evaluate({ ...dto, printerId: printer.userId }, model, printer, policy, isDemo, buyerId);
        const rating = ratings.get(printer.userId);
        return {
          printerId: printer.userId, name: printer.user.name, printerModel: printer.printerModel,
          eligible: !!result.snapshot,
          reasons: result.reasons,
          totalPaise: result.snapshot?.calculation.totalPaise ?? null,
          distanceKm: result.assessment.distance,
          turnaroundDays: printer.avgTurnaroundDays != null && printer.avgTurnaroundDays > 0 ? printer.avgTurnaroundDays : null,
          activeJobs: result.assessment.activeJobs,
          maxActiveJobs: printer.maxActiveJobs,
          rating: rating ? rating.sum / rating.count : null,
          ratingCount: rating?.count ?? 0,
        };
      });
      return rankPrinters(rows, dto.sort);
    }, { isolationLevel: 'RepeatableRead' });
  }

  issueReplacement(buyerId: string, orderId: string, dto: ReplacementPrinterDto, remote?: string) {
    return fulfillmentTransaction(this.prisma, async tx => {
      const order = await this.getPaidPendingOrder(tx, orderId, buyerId, remote);
      return this.storeQuote(tx, buyerId, { ...this.replacementSettings(order, dto), printerId: dto.printerId }, order);
    });
  }

  async compareReplacement(buyerId: string, orderId: string, dto: ReplacementLocationDto, remote?: string) {
    const order = await this.getPaidPendingOrder(this.prisma, orderId, buyerId, remote);
    return this.compare(this.replacementSettings(order, dto), buyerId, order);
  }

  private replacementSettings(order: MatchingOrder, dto: ReplacementLocationDto) {
    const quote = effectiveQuote(order);
    if (!quote) throw new BadRequestException('This historical order has no quote to replace');
    const recorded = orderEligibility(order).destination;
    const requested = destinationFor(dto);
    if (recorded && requested && digest(recorded) !== digest(requested)) {
      throw new BadRequestException('Use the delivery location recorded for this order');
    }
    const point = recorded ?? requested;
    return {
      ...settingsFor(quote), sort: dto.sort,
      deliveryLatitude: point?.latitude, deliveryLongitude: point?.longitude,
    };
  }

  acceptReplacement(buyerId: string, orderId: string, dto: AcceptReplacementQuoteDto, remote?: string) {
    return fulfillmentTransaction(this.prisma, async tx => {
      const quote = await tx.manufacturingQuote.findUnique({ where: { id: dto.quoteId, buyerId, replacementOrderId: orderId } });
      if (!quote) throw new NotFoundException('Replacement quote not found');
      const prior = await tx.orderQuoteRevision.findUnique({ where: { quoteId: quote.id } });
      if (prior) {
        if (dto.acknowledgedTotalPaise !== quote.totalPaise || dto.acknowledgedAdjustmentPaise !== prior.adjustmentPaise) {
          throw new ConflictException('Confirm the replacement total and adjustment shown');
        }
        const existing = await tx.printJob.findFirst({
          where: { orderId, order: { buyerId, fulfillmentQuoteId: quote.id } },
        });
        if (!existing) throw new ConflictException('The accepted replacement is no longer assigned');
        return existing;
      }

      const order = await this.getPaidPendingOrder(tx, orderId, buyerId, remote);
      const current = effectiveQuote(order);
      const point = quoteDestination(quote.snapshot);
      if (!current || !point || quote.expiresAt.getTime() <= Date.now()) {
        throw new ConflictException('Request a fresh replacement quote');
      }
      const settled = order.fulfillmentQuote?.totalPaise ?? toPaise(order.payment.amount);
      const adjustment = quote.totalPaise - settled;
      if (dto.acknowledgedTotalPaise !== quote.totalPaise || dto.acknowledgedAdjustmentPaise !== adjustment) {
        throw new ConflictException('Confirm the replacement total and adjustment shown');
      }
      const resolved = await this.resolveInputs(tx, {
        ...settingsFor(quote), deliveryLatitude: point.latitude, deliveryLongitude: point.longitude,
      }, buyerId, order);
      if (!resolved.snapshot || digest({
        ...resolved.snapshot, replacement: { orderId, previousQuoteId: current.id, previousTotalPaise: settled },
      }) !== quote.fingerprint || quote.expiresAt.getTime() <= Date.now()) {
        throw new ConflictException('The replacement quotation changed. Request a fresh quote.');
      }
      if (!this.mayReconcile(order, resolved.snapshot.calculation, adjustment)) {
        throw new ConflictException('This paid order needs payment reconciliation before changing its financial terms');
      }

      await tx.order.update({
        where: { id: orderId, status: OrderStatus.PENDING },
        data: { status: OrderStatus.MATCHED, fulfillmentQuoteId: quote.id },
      });
      const revision = await tx.orderQuoteRevision.count({ where: { orderId } });
      await tx.orderQuoteRevision.create({
        data: {
          orderId, quoteId: quote.id, revision: revision + 1, previousTotalPaise: settled,
          adjustmentPaise: adjustment, simulated: order.payment.status === PaymentStatus.SIMULATED_PAID,
        },
      });
      return tx.printJob.create({ data: { orderId, printerId: quote.printerId, assignedAt: new Date() } });
    });
  }

  private async getPaidPendingOrder(tx: Prisma.TransactionClient, orderId: string, buyerId: string, remote?: string) {
    const order = await tx.order.findUnique({ where: { id: orderId, buyerId }, include: orderMatchingInclude });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.PENDING) throw new BadRequestException('Only an unassigned order can change printers');
    if (!order.payment) throw new BadRequestException('This order does not have a payment to reconcile');
    requireManufacturingPayment(order.payment.status, remote, order.isDemo);
    return { ...order, payment: order.payment };
  }

  private mayReconcile(order: MatchingOrder & { payment: NonNullable<MatchingOrder['payment']> },
    calculation: ReturnType<typeof calculateManufacturingCost>, adjustment: number) {
    if (order.payment.status === PaymentStatus.SIMULATED_PAID) return true;
    return adjustment === 0 &&
      calculation.designerPayoutPaise === toPaise(order.payment.designerPayout) &&
      calculation.printerPayoutPaise === toPaise(order.payment.printerPayout) &&
      calculation.platformFeePaise === toPaise(order.payment.platformFee);
  }

  private async storeQuote(tx: Prisma.TransactionClient, buyerId: string, dto: QuoteRequestDto,
    replacement?: MatchingOrder & { payment: NonNullable<MatchingOrder['payment']> }) {
    const resolved = await this.resolveInputs(tx, dto, buyerId, replacement);
    if (!resolved.snapshot) return { status: 'QUOTE_REQUIRED', reason: resolved.reasons.join(' ') };
    const { snapshot } = resolved;
    const { totalPaise, designerPayoutPaise, printerPayoutPaise, platformFeePaise } = snapshot.calculation;
    const previousQuote = replacement ? effectiveQuote(replacement) : null;
    const previousTotalPaise = replacement
      ? replacement.fulfillmentQuote?.totalPaise ?? toPaise(replacement.payment.amount)
      : null;
    const revision = replacement && previousQuote && previousTotalPaise !== null
      ? { orderId: replacement.id, previousQuoteId: previousQuote.id, previousTotalPaise }
      : null;
    const saved = revision ? { ...snapshot, replacement: revision } : snapshot;
    const quote = await tx.manufacturingQuote.create({
      data: {
        buyerId, ...snapshot.settings, snapshot: saved, fingerprint: digest(saved),
        replacementOrderId: replacement?.id,
        totalPaise, designerPayoutPaise, printerPayoutPaise, platformFeePaise,
        expiresAt: new Date(Date.now() + QUOTE_TTL_MS),
      },
      select: { id: true, expiresAt: true },
    });
    const adjustmentPaise = previousTotalPaise == null ? null : totalPaise - previousTotalPaise;
    return {
      status: 'QUOTED', ...quote, ...snapshot.settings,
      previousTotalPaise, adjustmentPaise,
      canApply: !replacement || adjustmentPaise == null || this.mayReconcile(replacement, snapshot.calculation, adjustmentPaise),
      calculation: snapshot.calculation, printer: snapshot.printer,
      measurement: {
        source: snapshot.measurement.source, xMicrons: snapshot.measurement.xMicrons,
        yMicrons: snapshot.measurement.yMicrons, zMicrons: snapshot.measurement.zMicrons,
      },
    };
  }

  private async buyerScope(tx: Prisma.TransactionClient, buyerId: string, modelDemoKey?: string | null) {
    const buyer = await tx.user.findUnique({ where: { id: buyerId }, select: { demoKey: true } });
    const isDemo = Boolean(modelDemoKey);
    const mismatch = isDemo && (!buyer?.demoKey || !demoEnabled())
      ? 'Use a local demonstration Buyer account to order this model.'
      : !isDemo && buyer?.demoKey ? 'Demonstration Buyer accounts can only order demonstration models.' : null;
    return { isDemo, mismatch };
  }

  private async pricingContext(tx: Prisma.TransactionClient, dto: MatchRequestDto, buyerId: string, where: Prisma.PrinterProfileWhereInput) {
    const { modelId, material, infillPercent, layerMicrons, scalePercent = 100 } = dto;
    const settings = { modelId, material, infillPercent, layerMicrons };
    const [model, policy] = await Promise.all([
      tx.model3D.findUnique({ where: { id: modelId }, select: {
        status: true, designerId: true, designerRoyaltyPaise: true, boundingBoxX: true, boundingBoxY: true, boundingBoxZ: true, demoKey: true,
      } }),
      tx.manufacturingQuotePolicy.findUnique({ where: { id: 1 } }),
    ]);
    const scope = await this.buyerScope(tx, buyerId, model?.demoKey);
    const printers = scope.mismatch ? [] : await tx.printerProfile.findMany({
        where: { AND: [where, { user: { demoKey: scope.isDemo ? { not: null } : null } }] }, select: {
          ...matchingPrinterSelect,
          manufacturingRates: { where: { material } },
          manufacturingMeasurements: { where: settings },
          scaledManufacturingMeasurements: { where: { ...settings, scalePercent } },
        },
    });
    return { model, policy, printers, ...scope };
  }

  private async resolveInputs(tx: Prisma.TransactionClient, dto: QuoteRequestDto, buyerId: string, existingOrder?: Pick<MatchingOrder, 'id'>) {
    const { model, policy, printers: [printer], isDemo, mismatch } = await this.pricingContext(tx, dto, buyerId, { userId: dto.printerId });
    if (!model || model.status !== ModelStatus.LIVE) return { snapshot: null, reasons: ['This listing is unavailable.'], isDemo };
    // Existing paid orders keep their fulfillment path if the listing later changes hands.
    if (!existingOrder && model.designerId === buyerId) return { snapshot: null, reasons: ['You cannot purchase your own listing.'], isDemo };
    if (mismatch || !printer) return { snapshot: null, reasons: [mismatch ?? 'Choose a verified printer.'], isDemo };
    return { ...this.evaluate(dto, model, printer, policy, isDemo, buyerId), isDemo };
  }

  private evaluate(dto: QuoteRequestDto, model: PricingModel, printer: PricingPrinter, policy: { commissionBps: number } | null,
    isDemo: boolean, buyerId: string) {
    const settings = settingsFor(dto);
    const destination = destinationFor(dto);
    const [measured] = settings.scalePercent === 100 ? printer.manufacturingMeasurements : printer.scaledManufacturingMeasurements;
    const [rate] = printer.manufacturingRates;
    const catalog = scaledCatalogDimensions(model, settings.scalePercent);
    const assessment = assessPrinter(printer, {
      material: settings.material, measured: measured ?? null, catalog, destination, requireServiceProfile: true, isDemo, buyerId,
    });
    const reasons = [...assessment.unavailable];
    if (!measured) reasons.push('Slicer or print measurements are missing for these exact settings.');
    if (!isDemo && measured?.source === 'GEOMETRY_ESTIMATE') reasons.push('A reviewed print measurement or slicer estimate is required.');
    if (!rate) reasons.push('Manufacturing rates for this material are unavailable.');
    if (model.designerRoyaltyPaise == null) reasons.push('The designer has not set a royalty for this model.');
    if (!policy) reasons.push('The platform quotation policy is unavailable.');
    if (reasons.length || !measured || !rate || model.designerRoyaltyPaise == null || !policy) {
      return { snapshot: null, reasons, assessment };
    }
    try {
      const calculation = calculateManufacturingCost(rate, measured, settings.quantity, model.designerRoyaltyPaise, policy.commissionBps);
      return {
        reasons: ['Verified printer with compatible material, build volume, capacity and service radius.'],
        assessment,
        snapshot: {
          version: 2, settings, deliveryPoint: destination,
          printer: { userId: printer.userId, name: printer.user.name, printerModel: printer.printerModel },
          buildVolumeMm: [printer.buildVolumeXMm, printer.buildVolumeYMm, printer.buildVolumeZMm],
          catalogDimensions: catalog,
          rates: { ...rate, updatedAt: rate.updatedAt.toISOString() },
          measurement: { ...measured, updatedAt: measured.updatedAt.toISOString() },
          designerRoyaltyPaisePerUnit: model.designerRoyaltyPaise,
          commissionBps: policy.commissionBps,
          calculation,
        },
      };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return { snapshot: null, reasons: [error.message], assessment };
    }
  }
}

