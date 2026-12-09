const { UnauthorizedException } = require('@nestjs/common');
const { Test } = require('@nestjs/testing');
const { ModelStatus, OrderStatus, PaymentStatus, Role } = require('@prisma/client');
const { AdminController } = require('../src/admin/admin.controller');
const { AdminService } = require('../src/admin/admin.service');
const { JwtAuthGuard } = require('../src/auth/guards/jwt-auth.guard');
const { CatalogService } = require('../src/catalog/catalog.service');
const { MatchingService } = require('../src/matching/matching.service');
const { OrdersService } = require('../src/orders/orders.service');
const { PaymentsController } = require('../src/payments/payments.controller');
const { PrintersService } = require('../src/printers/printers.service');
const { PrinterVerificationService } = require('../src/printers/printer-verification.service');
const { PrismaService } = require('../src/prisma/prisma.service');
const { SocialService } = require('../src/social/social.service');

const user = { id: 'buyer-1', name: 'Test Buyer', email: 'buyer@example.test', passwordHash: 'fixture-hash' };
const shippingAddress = { line1: 'Fixture Street', latitude: '19.1', longitude: '72.9' };
const payment = {
  id: 'payment-1', status: PaymentStatus.PAID, amount: '500.00', createdAt: new Date(0),
  stripePaymentIntentId: 'gateway-fixture', platformFee: '50.00', designerPayout: '100.00', printerPayout: '350.00',
};
const model = { id: 'model-1', title: 'Test Cube', status: ModelStatus.LIVE, fileKey: 'fixture.stl' };

function project(row, query) {
  if (row == null) return row;
  const result = query.select ? {} : { ...row };
  for (const [field, selection] of Object.entries(query.select ?? query.include ?? {})) {
    result[field] = selection === true ? row[field] : project(row[field], selection);
  }
  return result;
}

describe('Admin dispute response', () => {
  let app;
  let base;

  beforeAll(async () => {
    const row = {
      id: 'order-1', status: OrderStatus.DISPUTED, quantity: 1, updatedAt: new Date(0), buyer: user,
      shippingAddress, model, printJob: { id: 'job-1', failureReason: 'Fixture failure' },
    };
    const orders = { findMany: jest.fn(async query => [project(row, query)]), count: async () => 1 };
    const module = await Test.createTestingModule({
      controllers: [AdminController],
      providers: [
        AdminService,
        { provide: PrinterVerificationService, useValue: {} },
        { provide: PrismaService, useValue: { order: orders, $transaction: queries => Promise.all(queries) } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context) {
          const req = context.switchToHttp().getRequest();
          const role = req.headers['x-polyhub-test-role'];
          if (!role) throw new UnauthorizedException();
          req.user = { roles: [role] };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  test.each([Role.BUYER, Role.DESIGNER, Role.PRINTER_OWNER])('denies the %s role', async role => {
    const res = await fetch(base + '/admin/orders/disputed', { headers: { 'x-polyhub-test-role': role } });
    expect(res.status).toBe(403);
  });

  test('denies an unauthenticated request', async () => {
    expect((await fetch(base + '/admin/orders/disputed')).status).toBe(401);
  });

  test('gives Admins only the buyer and order fields needed for a dispute', async () => {
    const res = await fetch(base + '/admin/orders/disputed', { headers: { 'x-polyhub-test-role': Role.ADMIN } });
    expect(res.status).toBe(200);
    const { items: [order] } = await res.json();
    expect(order.buyer).toEqual({ id: user.id, name: user.name });
    expect(order).not.toHaveProperty('shippingAddress');
    expect(order.printJob.failureReason).toBe('Fixture failure');
  });
});

test('removes contact emails from social identities', async () => {
  const prisma = {
    follow: { findMany: async query => [project({ follower: user, following: user }, query)] },
    licenseGrant: { findMany: async query => [project({ model, requester: user }, query)] },
  };
  const social = new SocialService(prisma);
  const identity = { id: user.id, name: user.name };
  expect(await social.listFollowers('designer-1')).toEqual([identity]);
  expect(await social.listFollowing('designer-1')).toEqual([identity]);
  const [grant] = await social.listIncomingLicenseRequests('designer-1');
  expect(grant.requester).toEqual(identity);
});

test('returns candidate distance without exact coordinates or contact details', async () => {
  const printer = {
    userId: 'printer-1', printerModel: null, latitude: 19, longitude: 72.9, user,
    isVerified: true, acceptingOrders: true, maxActiveJobs: 2, serviceRadiusKm: 50,
    materialsSupported: ['PLA'], buildVolumeXMm: 220, buildVolumeYMm: 220, buildVolumeZMm: 250,
    _count: { printJobs: 0 },
  };
  const prisma = { printerProfile: { findMany: async query => [project(printer, query)] } };
  const matching = new MatchingService(prisma);
  const [candidate] = await matching.findCandidates({
    material: 'PLA', destination: { latitude: 19.1, longitude: 72.9 },
    measured: { xMicrons: 10_000, yMicrons: 10_000, zMicrons: 10_000 }, catalog: null, requireServiceProfile: true,
  });
  expect(candidate).toEqual({ userId: 'printer-1', printerModel: null, user: { id: user.id, name: user.name }, distanceKm: 11 });
});

test('keeps job distance and the assigned printer’s payout without shipping or other payment data', async () => {
  const row = { id: 'job-1', printer: { latitude: 19, longitude: 72.9 }, order: { shippingAddress, model, payment, buyer: user } };
  const findMany = jest.fn(async query => [project(row, query)]);
  const printers = new PrintersService({
    printJob: { findMany },
    declinedPrintAssignment: { findMany: async () => [] },
    $transaction: async queries => Promise.all(queries),
  });
  const [job] = await printers.listMyJobs('printer-1');
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { printerId: 'printer-1' } }));
  expect(job).not.toHaveProperty('printer');
  expect(job).not.toHaveProperty('order.shippingAddress');
  expect(job.distanceKm).toBe(11);
  expect(job.order.buyer).toEqual({ name: user.name });
  expect(job.order.payment).toEqual({ status: PaymentStatus.PAID, printerPayout: '350.00' });
});

test('returns only the buyer’s payment status, amount and PolyHub receipt reference', async () => {
  const row = { id: 'order-1', buyerId: user.id, model, payment, printJob: null };
  const prisma = {
    order: {
      findMany: async query => [project(row, query)],
      findUnique: async query => project(row, query),
    },
  };
  const orders = new OrdersService(prisma);
  const expected = { id: payment.id, status: payment.status, amount: payment.amount, createdAt: payment.createdAt };
  const [listed] = await orders.listForBuyer(user.id);
  expect(listed.payment).toEqual(expected);
  expect((await orders.findOne(row.id, user.id)).payment).toEqual(expected);
  await expect(orders.findOne(row.id, 'other-buyer')).rejects.toMatchObject({ status: 404 });
});

test('passes the authenticated buyer identity to payment verification', async () => {
  const verifyPayment = jest.fn();
  const controller = new PaymentsController({ verifyPayment });
  await controller.verify({ user: { userId: user.id } }, { razorpayOrderId: 'fixture' });
  expect(verifyPayment).toHaveBeenCalledWith(expect.objectContaining({ buyerId: user.id }));
});

test('permits public previews only for live models', async () => {
  const findUnique = jest.fn(async () => model);
  const getPresignedDownloadUrl = jest.fn(async () => 'https://example.test/preview');
  const catalog = new CatalogService({ model3D: { findUnique } }, { getPresignedDownloadUrl });
  await expect(catalog.getViewUrl(model.id)).resolves.toEqual({ url: 'https://example.test/preview' });
  findUnique.mockResolvedValue({ ...model, status: ModelStatus.DRAFT });
  getPresignedDownloadUrl.mockClear();
  await expect(catalog.findPublicModel(model.id)).rejects.toMatchObject({ status: 404 });
  await expect(catalog.getViewUrl(model.id)).rejects.toMatchObject({ status: 404 });
  expect(getPresignedDownloadUrl).not.toHaveBeenCalled();
});
