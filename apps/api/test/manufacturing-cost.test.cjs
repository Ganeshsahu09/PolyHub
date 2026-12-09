const { calculateManufacturingCost, fitsBuildVolume } = require('../src/manufacturing/manufacturing-cost');

const rates = {
  materialPaisePerKg: 80_000,
  electricityPaisePerKwh: 900,
  powerWatts: 120,
  machinePaisePerHour: 3000,
  labourPaisePerHour: 20000,
  wasteBps: 500,
  deliveryPaise: 6000,
};
const measured = { partMg: 40_000, supportMg: 5_000, printSeconds: 5400, labourSeconds: 450 };

test('prices all nine INR lines and balances financial allocations', () => {
  const result = calculateManufacturingCost(rates, measured, 2, 2000, 1200);
  expect(result.currency).toBe('INR');
  expect(result.quantities).toEqual({
    partMg: 80_000, supportMg: 10_000, wasteMg: 4500, printSeconds: 10800, labourSeconds: 900,
    wattSeconds: 1_296_000,
  });
  expect(result.lines).toEqual({
    partMaterial: 6400, supportMaterial: 800, waste: 360, electricity: 324, machine: 9000, labour: 5000,
    designerRoyalty: 4000, platformCommission: 3106, delivery: 6000,
  });
  expect(result.totalPaise).toBe(34990);
  expect(result.printerPayoutPaise + result.designerPayoutPaise + result.platformFeePaise).toBe(result.totalPaise);
});

test('recomputes variable charges for quantity while charging delivery once', () => {
  const one = calculateManufacturingCost(rates, measured, 1, 2000, 1200);
  const two = calculateManufacturingCost(rates, measured, 2, 2000, 1200);
  expect(one.totalPaise).toBe(20495);
  expect(two.totalPaise).toBe(2 * one.totalPaise - rates.deliveryPaise);
});

test('rounds each fractional line to paise without binary floating point', () => {
  const fractional = { ...rates, materialPaisePerKg: 100, wasteBps: 0, electricityPaisePerKwh: 0, machinePaisePerHour: 0, labourPaisePerHour: 0, deliveryPaise: 1 };
  const low = calculateManufacturingCost(fractional, { ...measured, partMg: 4999, supportMg: 0 }, 1, 0, 0);
  const half = calculateManufacturingCost(fractional, { ...measured, partMg: 5000, supportMg: 0 }, 1, 0, 0);
  expect(low.lines.partMaterial).toBe(0);
  expect(half.lines.partMaterial).toBe(1);
  expect(half.totalPaise).toBe(2);
});

test('rejects an out-of-range order total', () => {
  expect(() => calculateManufacturingCost(rates, measured, 100, 100_000_000, 1200)).toThrow(RangeError);
});

test('requires measured dimensions to fit all build axes', () => {
  const printer = { buildVolumeXMm: 201.2, buildVolumeYMm: 202, buildVolumeZMm: 240 };
  const part = { xMicrons: 201200, yMicrons: 201000, zMicrons: 240000 };
  expect(fitsBuildVolume(printer, part)).toBe(true);
  expect(fitsBuildVolume(printer, { ...part, xMicrons: 201201 })).toBe(false);
  expect(fitsBuildVolume({ ...printer, buildVolumeZMm: null }, part)).toBe(false);
});
