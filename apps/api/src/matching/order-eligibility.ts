import { Prisma } from '@prisma/client';
import { PartDimensions, deliveryPoint, scaledCatalogDimensions } from './printer-eligibility';

export const orderMatchingInclude = {
  payment: true,
  model: { select: { boundingBoxX: true, boundingBoxY: true, boundingBoxZ: true } },
  variant: { select: { material: true, scalePercent: true } },
  quote: true,
  fulfillmentQuote: true,
  _count: { select: { declinedAssignments: true } },
} satisfies Prisma.OrderInclude;

export type MatchingOrder = Prisma.OrderGetPayload<{ include: typeof orderMatchingInclude }>;

function object(value: Prisma.JsonValue) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

export function quoteDimensions(snapshot: Prisma.JsonValue): PartDimensions | null {
  const value = object(object(snapshot)?.measurement ?? null);
  const { xMicrons, yMicrons, zMicrons } = value ?? {};
  if (typeof xMicrons !== 'number' || typeof yMicrons !== 'number' || typeof zMicrons !== 'number') return null;
  return { xMicrons, yMicrons, zMicrons };
}

export function quoteDestination(snapshot: Prisma.JsonValue) {
  return deliveryPoint(object(snapshot)?.deliveryPoint);
}

export function quotePrintMinutes(snapshot: Prisma.JsonValue) {
  const calculation = object(object(snapshot)?.calculation ?? null);
  const seconds = object(calculation?.quantities ?? null)?.printSeconds;
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds / 60) : null;
}

export function effectiveQuote(order: MatchingOrder) {
  return order.fulfillmentQuote ?? order.quote;
}

export function orderEligibility(order: MatchingOrder) {
  const quote = effectiveQuote(order);
  const scalePercent = quote?.scalePercent ?? order.variant?.scalePercent ?? 100;
  const quotedDestination = quote ? quoteDestination(quote.snapshot) : null;
  return {
    isDemo: Boolean(order.isDemo),
    buyerId: order.buyerId,
    material: quote?.material ?? order.variant?.material ?? 'PLA',
    measured: quote ? quoteDimensions(quote.snapshot) : null,
    catalog: scaledCatalogDimensions(order.model, scalePercent),
    destination: quotedDestination ?? deliveryPoint(order.shippingAddress),
    requireServiceProfile: Boolean(quotedDestination),
  };
}

export function requiredPrinterId(order: MatchingOrder) {
  const quote = effectiveQuote(order);
  // Older quotes can still be offered on their existing terms after a decline.
  return quote && (quoteDestination(quote.snapshot) || !order._count.declinedAssignments)
    ? quote.printerId : undefined;
}
