const { assessPrinter, scaledCatalogDimensions } = require('../src/matching/printer-eligibility');
const { distanceKm } = require('../src/matching/distance-km');
const { rankPrinters } = require('../src/matching/rank-printers');

const printer = {
  isVerified: true, acceptingOrders: true, latitude: 0, longitude: 0,
  maxActiveJobs: 2, serviceRadiusKm: 20, materialsSupported: ['PLA', 'abs', 'PETG', 'PA-CF'],
  buildVolumeXMm: 200, buildVolumeYMm: 200, buildVolumeZMm: 200,
  _count: { printJobs: 1 },
};
const bounds = { boundingBoxX: 100, boundingBoxY: 90, boundingBoxZ: 80 };
const input = { material: 'PLA', measured: null, catalog: scaledCatalogDimensions(bounds, 100),
  destination: { latitude: 0, longitude: 0.1 }, requireServiceProfile: true };

test.each(['PLA', 'ABS', 'PETG', 'PA-CF'])('checks declared %s support', material => {
  expect(assessPrinter(printer, { ...input, material }).unavailable).toEqual([]);
});

test('rejects incompatible, unavailable, over-capacity or unverified equipment', () => {
  const result = assessPrinter({ ...printer, isVerified: false, acceptingOrders: false, maxActiveJobs: 1 }, { ...input, material: 'TPU' });
  expect(result.unavailable).toEqual(expect.arrayContaining([
    'Printer verification is required.', 'Printer is not accepting orders.',
    'Requested material is not supported.', 'Printer has reached its active job limit.',
  ]));
});

test('uses measured orientation and scaled catalog dimensions, never a guessed box', () => {
  expect(scaledCatalogDimensions(bounds, 201).xMicrons).toBe(201000);
  expect(assessPrinter(printer, { ...input, catalog: scaledCatalogDimensions(bounds, 201) }).unavailable).toContain(
    'The scaled model exceeds the printer build volume.',
  );
  expect(assessPrinter(printer, { ...input, catalog: null, measured: null }).unavailable).toContain('Model dimensions are unavailable.');
  expect(assessPrinter(printer, { ...input, measured: { xMicrons: 201000, yMicrons: 10, zMicrons: 10 } }).unavailable).not.toEqual([]);
});

test('honours the exact radius at the boundary without rounding eligibility', () => {
  const boundary = distanceKm(0, 0, 0, 0.1);
  expect(assessPrinter({ ...printer, serviceRadiusKm: boundary }, input).unavailable).toEqual([]);
  expect(assessPrinter({ ...printer, serviceRadiusKm: boundary - 0.001 }, input).unavailable).toContain(
    'Delivery location is outside the printer service radius.',
  );
  expect(assessPrinter({ ...printer, latitude: null }, input).distance).toBeNull();
  expect(assessPrinter(printer, { ...input, destination: null }).unavailable).toContain('A delivery location is required.');
});

test('sorts on real metrics and does not treat missing turnaround as fastest', () => {
  const row = { eligible: true, activeJobs: 0, rating: null };
  const rows = [
    { ...row, printerId: 'A', totalPaise: 5000, distanceKm: 11.1, turnaroundDays: null },
    { ...row, printerId: 'B', totalPaise: 6000, distanceKm: 7.1, turnaroundDays: 2 },
  ];
  expect(rankPrinters(rows, 'price')[0].printerId).toBe('A');
  expect(rankPrinters(rows, 'distance')[0].printerId).toBe('B');
  expect(rankPrinters(rows, 'turnaround')[0].printerId).toBe('B');
  expect(rankPrinters(rows).filter(item => item.recommended)).toHaveLength(1);
});
