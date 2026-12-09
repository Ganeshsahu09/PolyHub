import { OrderStatus, Prisma } from '@prisma/client';
import { fitsBuildVolume, supportsMaterial } from '../manufacturing/manufacturing-cost';
import { distanceKm, readCoordinates } from './distance-km';

export type Point = { latitude: number; longitude: number };
export type PartDimensions = { xMicrons: number; yMicrons: number; zMicrons: number };

const activeStatuses = [
  OrderStatus.MATCHED, OrderStatus.PRINTING, OrderStatus.PRINT_COMPLETED, OrderStatus.QUALITY_PASSED, OrderStatus.PACKAGED,
];

export const matchingPrinterSelect = {
  userId: true, printerModel: true, isVerified: true, acceptingOrders: true, materialsSupported: true,
  buildVolumeXMm: true, buildVolumeYMm: true, buildVolumeZMm: true, latitude: true, longitude: true,
  serviceRadiusKm: true, maxActiveJobs: true, avgTurnaroundDays: true,
  user: { select: { id: true, name: true, suspendedAt: true, demoKey: true } },
  _count: { select: { printJobs: { where: { order: { status: { in: activeStatuses } } } } } },
} satisfies Prisma.PrinterProfileSelect;

export type MatchingPrinter = Prisma.PrinterProfileGetPayload<{ select: typeof matchingPrinterSelect }>;

export function deliveryPoint(input: unknown): Point | null {
  const { latitude, longitude } = readCoordinates(input);
  if (latitude == null || longitude == null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

export function scaledCatalogDimensions(
  model: { boundingBoxX: number | null; boundingBoxY: number | null; boundingBoxZ: number | null },
  scalePercent: number,
): PartDimensions | null {
  const { boundingBoxX: x, boundingBoxY: y, boundingBoxZ: z } = model;
  if (x == null || y == null || z == null || ![x, y, z].every(value => Number.isFinite(value) && value > 0)) return null;
  const scaled = (value: number) => Math.ceil(value * scalePercent * 10 - 1e-7);
  return { xMicrons: scaled(x), yMicrons: scaled(y), zMicrons: scaled(z) };
}

function fitsRotatableBounds(printer: MatchingPrinter, dimensions: PartDimensions) {
  const bed = [printer.buildVolumeXMm, printer.buildVolumeYMm, printer.buildVolumeZMm];
  if (bed.some(value => value == null || !Number.isFinite(value) || value <= 0)) return false;
  const sortedBed = bed.map(value => Math.floor(value! * 1000 + 1e-7)).sort((a, b) => a - b);
  const part = [dimensions.xMicrons, dimensions.yMicrons, dimensions.zMicrons].sort((a, b) => a - b);
  return part.every((value, axis) => value <= sortedBed[axis]);
}

export function assessPrinter(
  printer: MatchingPrinter,
  options: {
    material: string;
    measured: PartDimensions | null;
    catalog: PartDimensions | null;
    destination: Point | null;
    requireServiceProfile: boolean;
    isDemo?: boolean;
    buyerId?: string;
  },
) {
  const { material, measured, catalog, destination, requireServiceProfile } = options;
  const unavailable: string[] = [];
  if (options.buyerId && printer.userId === options.buyerId) unavailable.push('You cannot manufacture your own order.');
  if (Boolean(printer.user?.demoKey) !== Boolean(options.isDemo)) {
    unavailable.push('Demonstration printers serve demonstration orders only.');
  }
  if (!printer.isVerified) unavailable.push('Printer verification is required.');
  if (printer.user?.suspendedAt) unavailable.push('Printer account is unavailable.');
  if (!printer.acceptingOrders) unavailable.push('Printer is not accepting orders.');
  if (!supportsMaterial(printer.materialsSupported, material)) unavailable.push('Requested material is not supported.');
  if (!measured && !catalog) unavailable.push('Model dimensions are unavailable.');
  if ([printer.buildVolumeXMm, printer.buildVolumeYMm, printer.buildVolumeZMm]
    .some(value => value == null || !Number.isFinite(value) || value <= 0)) {
    unavailable.push('Printer build volume is incomplete.');
  } else if ((catalog && !fitsRotatableBounds(printer, catalog)) ||
      (measured && !fitsBuildVolume(printer, measured))) {
    unavailable.push('The scaled model exceeds the printer build volume.');
  }

  const activeJobs = printer._count.printJobs;
  if (printer.maxActiveJobs != null && activeJobs >= printer.maxActiveJobs) {
    unavailable.push('Printer has reached its active job limit.');
  } else if (requireServiceProfile && printer.maxActiveJobs == null) {
    unavailable.push('Printer has not configured its active job limit.');
  }
  const servicePoint = deliveryPoint(printer);
  const radius = printer.serviceRadiusKm;
  let distance: number | null = null;
  if (destination && servicePoint) {
    distance = distanceKm(destination.latitude, destination.longitude, servicePoint.latitude, servicePoint.longitude);
    if (radius != null && distance != null && distance > radius + 1e-8) {
      unavailable.push('Delivery location is outside the printer service radius.');
    }
  }
  if (requireServiceProfile && !destination) unavailable.push('A delivery location is required.');
  if (requireServiceProfile && (!servicePoint || radius == null)) unavailable.push('Printer service location or radius is unavailable.');
  return { unavailable, distance, activeJobs };
}
