import type { ManufacturingMeasurementDto, ManufacturingRateDto } from './manufacturing.dto';

type Rates = Omit<ManufacturingRateDto, 'material'>;
type Measures = Pick<ManufacturingMeasurementDto, 'partMg' | 'supportMg' | 'printSeconds' | 'labourSeconds'>;

function roundHalfUp(numerator: bigint, denominator: bigint) {
  return (2n * numerator + denominator) / (2n * denominator);
}

export function calculateManufacturingCost(
  rates: Rates,
  measured: Measures,
  quantity: number,
  royaltyPaisePerUnit: number,
  commissionBps: number,
) {
  const count = BigInt(quantity);
  const partMg = BigInt(measured.partMg) * count;
  const supportMg = BigInt(measured.supportMg) * count;
  const wasteMg = roundHalfUp((partMg + supportMg) * BigInt(rates.wasteBps), 10_000n);
  const printSeconds = BigInt(measured.printSeconds) * count;
  const labourSeconds = BigInt(measured.labourSeconds) * count;
  const materialPrice = BigInt(rates.materialPaisePerKg);
  const amounts = {
    partMaterial: roundHalfUp(partMg * materialPrice, 1_000_000n),
    supportMaterial: roundHalfUp(supportMg * materialPrice, 1_000_000n),
    waste: roundHalfUp(wasteMg * materialPrice, 1_000_000n),
    electricity: roundHalfUp(
      BigInt(rates.powerWatts) * printSeconds * BigInt(rates.electricityPaisePerKwh), 3_600_000n,
    ),
    machine: roundHalfUp(printSeconds * BigInt(rates.machinePaisePerHour), 3600n),
    labour: roundHalfUp(labourSeconds * BigInt(rates.labourPaisePerHour), 3600n),
  };
  const manufacturing = Object.values(amounts).reduce((sum, line) => sum + line, 0n);
  const designerRoyalty = BigInt(royaltyPaisePerUnit) * count;
  const platformCommission = roundHalfUp((manufacturing + designerRoyalty) * BigInt(commissionBps), 10_000n);
  const delivery = BigInt(rates.deliveryPaise);
  const total = manufacturing + designerRoyalty + platformCommission + delivery;
  if (total <= 0n || total > 999_999_999n) throw new RangeError('Quotation total is outside the supported INR range');

  return {
    currency: 'INR' as const,
    quantities: {
      partMg: Number(partMg),
      supportMg: Number(supportMg),
      wasteMg: Number(wasteMg),
      printSeconds: Number(printSeconds),
      labourSeconds: Number(labourSeconds),
      wattSeconds: Number(BigInt(rates.powerWatts) * printSeconds),
    },
    lines: {
      partMaterial: Number(amounts.partMaterial),
      supportMaterial: Number(amounts.supportMaterial),
      waste: Number(amounts.waste),
      electricity: Number(amounts.electricity),
      machine: Number(amounts.machine),
      labour: Number(amounts.labour),
      designerRoyalty: Number(designerRoyalty),
      platformCommission: Number(platformCommission),
      delivery: Number(delivery),
    },
    manufacturingPaise: Number(manufacturing),
    totalPaise: Number(total),
    designerPayoutPaise: Number(designerRoyalty),
    printerPayoutPaise: Number(manufacturing + delivery),
    platformFeePaise: Number(platformCommission),
  };
}

export function supportsMaterial(materials: string[], material: string) {
  return materials.some(value => value.trim().toUpperCase() === material.trim().toUpperCase());
}

export function fitsBuildVolume(
  printer: { buildVolumeXMm: number | null; buildVolumeYMm: number | null; buildVolumeZMm: number | null },
  measured: { xMicrons: number; yMicrons: number; zMicrons: number },
) {
  const sizes = [printer.buildVolumeXMm, printer.buildVolumeYMm, printer.buildVolumeZMm];
  const part = [measured.xMicrons, measured.yMicrons, measured.zMicrons];
  return sizes.every((size, axis) => size != null && Number.isFinite(size) && Math.floor(size * 1000 + 1e-7) >= part[axis]);
}
