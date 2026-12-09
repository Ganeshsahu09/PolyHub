import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { assessPrinter, matchingPrinterSelect, PartDimensions, Point } from './printer-eligibility';

@Injectable()
export class MatchingService {
  constructor(private prisma: PrismaService) {}

  // Finds printers that can fulfill a given order: must support the
  // requested material, and (if the buyer's location is known) be
  // within a reasonable radius, ranked closest-first.
  async findCandidates(params: {
    material: string;
    destination: Point | null;
    measured: PartDimensions | null;
    catalog: PartDimensions | null;
    requireServiceProfile: boolean;
    buyerId: string;
    isDemo?: boolean;
    quotedPrinterId?: string;
  }) {
    const printers = await this.prisma.printerProfile.findMany({
      where: {
        isVerified: true,
        user: { suspendedAt: null, demoKey: params.isDemo ? { not: null } : null },
        ...(params.quotedPrinterId ? { userId: params.quotedPrinterId } : {}),
      },
      select: matchingPrinterSelect,
    });

    return printers.flatMap(printer => {
      const { unavailable, distance } = assessPrinter(printer, params);
      if (unavailable.length) return [];
      const { userId, printerModel, user } = printer;
      return [{ userId, printerModel, user: { id: user.id, name: user.name }, distance }];
    }).sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
      .map(({ distance, ...candidate }) => ({ ...candidate, distanceKm: distance == null ? null : Math.round(distance) }));
  }
}
