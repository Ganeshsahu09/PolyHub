'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { createInitialAdmin } = require('../scripts/bootstrap-admin.cjs');

module.exports = async function exercise({ db, origin, report, check, browserSmoke }) {
  async function call(method, url, actor, body) {
    const form = body instanceof FormData;
    return fetch(origin + url, {
      method, signal: AbortSignal.timeout(12000),
      headers: {
        ...(actor ? { Authorization: 'Bearer ' + actor.accessToken } : {}),
        ...(body === undefined || form ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined || form ? body : JSON.stringify(body),
    });
  }
  async function expect(method, url, actor, body, status) {
    const result = await call(method, url, actor, body);
    const data = await result.json();
    assert.equal(result.status, status, method + ' ' + url + ': ' + JSON.stringify(data.message ?? null));
    return data;
  }
  const get = (url, actor, status = 200) => expect('GET', url, actor, undefined, status);
  const post = (url, actor, body, status = 201) => expect('POST', url, actor, body, status);
  const patch = (url, actor, body, status = 200) => expect('PATCH', url, actor, body, status);
  const put = (url, actor, body, status = 200) => expect('PUT', url, actor, body, status);
  const password = randomBytes(24).toString('base64url');
  const login = (email, status = 201) => post('/auth/login', null, { email, password }, status);
  async function register(name, role, status = 201) {
    return post('/auth/register', null, {
      name, email: name.toLowerCase().replaceAll(' ', '-') + '@example.test', password, roles: [role],
    }, status);
  }

  const initial = { email: 'polyhub-admin@example.test', name: 'Phase Six Admin', password };
  const concurrentAdmins = await Promise.allSettled([createInitialAdmin(db, initial), createInitialAdmin(db, {
    ...initial, email: 'other-admin@example.test',
  })]);
  const bootstrapWinner = concurrentAdmins.find(result => result.status === 'fulfilled');
  assert(bootstrapWinner, 'Initial Admin bootstrap must succeed on an empty fixture');
  const bootstrapEmail = concurrentAdmins[0].status === 'fulfilled' ? initial.email : 'other-admin@example.test';
  const admin = await login(bootstrapEmail);
  const buyer = await register('Phase Six Buyer', 'BUYER');
  const designer = await register('Phase Six Designer', 'DESIGNER');
  const printer = await register('Phase Six Printer', 'PRINTER_OWNER');

  await check('Concurrent bootstrap creates one administrator, public Admin registration is blocked', async () => {
    assert.equal(concurrentAdmins.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(await db.userRole.count({ where: { role: 'ADMIN' } }), 1);
    await assert.rejects(createInitialAdmin(db, { ...initial, email: 'extra@example.test' }), /Administrator already exists/);
    await register('Unauthorised Admin', 'ADMIN', 400);
    assert.deepEqual(admin.user.roles, ['ADMIN']);
    assert.equal(await db.adminAuditLog.count({ where: { action: 'ADMIN_BOOTSTRAPPED' } }), 1);
  });
  await check('Admin APIs enforce database-backed roles, typed tokens and restricted response fields', async () => {
    await get('/admin/session', null, 401);
    for (const actor of [buyer, designer, printer]) {
      await get('/admin/analytics', actor, 403);
      await get('/admin/verifications', actor, 403);
      await put('/manufacturing/policy', actor, { commissionBps: 100 }, 403);
    }
    await get('/admin/session', { accessToken: admin.refreshToken }, 401);
    await post('/auth/refresh', null, { refreshToken: admin.accessToken }, 401);
    assert.deepEqual(await get('/admin/session', admin), { id: admin.user.id, role: 'ADMIN' });
    const directory = await get('/admin/users?pageSize=1&search=Buyer&role=BUYER&state=ACTIVE', admin);
    assert.equal(directory.total, 1);
    assert.equal(directory.items[0].id, buyer.user.id);
    assert(!JSON.stringify(directory).match(/password|sessionVersion|token/i));
    await get('/admin/users?pageSize=500', admin, 400);
    await patch('/admin/users/' + admin.user.id + '/state', admin, { action: 'suspend', reason: 'Fixture' }, 400);
    await patch('/admin/users/' + buyer.user.id + '/state', admin, { action: 'suspend', reason: 'Fixture', role: 'ADMIN' }, 400);
  });

  const profile = {
    printerModel: 'Fixture FDM', buildVolumeXMm: 220, buildVolumeYMm: 220, buildVolumeZMm: 250,
    acceptingOrders: true, maxActiveJobs: 4, serviceRadiusKm: 30, latitude: 19, longitude: 72.8,
    avgTurnaroundDays: 4, materialsSupported: ['PLA', 'PETG'],
  };
  await patch('/printers/me', printer, profile);
  await patch('/printers/me', printer, { isVerified: true }, 400);
  const listing = await post('/catalog/models', designer, {
    key: 'fixtures/phase6-part.glb', title: 'Phase Six Calibration Fixture',
    description: 'Synthetic Admin verification test model.', tags: [], category: 'Calibration',
    fileFormat: 'glb', originalFilename: 'phase6.glb', priceBase: 149.5,
  });
  await db.model3D.update({ where: { id: listing.id }, data: { boundingBoxX: 100, boundingBoxY: 80, boundingBoxZ: 60 } });
  await post('/catalog/models/' + listing.id + '/publish', designer);
  await patch('/manufacturing/models/' + listing.id + '/royalty', designer, { royaltyPaisePerUnit: 2000 });
  const rates = {
    material: 'PLA', materialPaisePerKg: 80000, electricityPaisePerKwh: 900, powerWatts: 120,
    machinePaisePerHour: 3000, labourPaisePerHour: 20000, wasteBps: 500, deliveryPaise: 6000,
  };
  await put('/manufacturing/rates', printer, rates);
  await put('/manufacturing/measurements', printer, {
    modelId: listing.id, material: 'PLA', infillPercent: 20, layerMicrons: 200,
    partMg: 40000, supportMg: 5000, printSeconds: 5400, labourSeconds: 450,
    xMicrons: 100000, yMicrons: 80000, zMicrons: 60000, source: 'SLICER', reference: 'Controlled synthetic slicer output',
  });
  await put('/manufacturing/policy', admin, { commissionBps: 1200, reason: 'Fixture initial commission' });
  const address = { line1: 'Fixture private street', city: 'Mumbai', postalCode: '400001', country: 'India' };
  const settings = { modelId: listing.id, material: 'PLA', quantity: 2, infillPercent: 20, layerMicrons: 200,
    scalePercent: 100, deliveryLatitude: 19.01, deliveryLongitude: 72.8 };
  const quote = () => post('/manufacturing/quotes', buyer, { ...settings, printerId: printer.user.id });
  const orders = (offer, status = 201) => post('/orders', buyer, {
    ...settings, printerId: printer.user.id, quoteId: offer.id, shippingAddress: address,
  }, status);
  const assign = (order, status = 201) => post('/orders/' + order.id + '/assign-printer', buyer, { printerId: printer.user.id }, status);
  const simulate = (order) => post('/payments/test', buyer, { orderId: order.id, method: 'UPI' });
  const orderAdmin = (order) => '/admin/orders/' + order.id;
  const jobPath = (job) => '/printers/me/jobs/' + job.id;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aAuoAAAAASUVORK5CYII=', 'base64');
  function evidence(bytes = png) {
    const form = new FormData();
    form.set('note', 'Fixture equipment and build specification');
    form.set('evidence', new Blob([bytes], { type: 'image/png' }), 'private-fixture-image.png');
    return form;
  }
  const review = (request, action, reason, status = 201) => post('/admin/verifications/' + request.id + '/review', admin, { action, reason }, status);

  await check('Unverified printers and invalid evidence cannot enter matching or the request queue', async () => {
    assert.match((await quote()).reason, /verif/i);
    await post('/printers/me/verification', printer, evidence(Buffer.from('invalid file')), 400);
    await post('/printers/me/verification', buyer, evidence(), 403);
  });
  const first = await post('/printers/me/verification', printer, evidence());
  await check('Requests can be reviewed while attachment bytes and original filename stay private', async () => {
    const page = await get('/admin/verifications?status=PENDING&pageSize=1&search=Phase', admin);
    assert.equal(page.total, 1);
    assert.equal(page.items[0].profileSnapshot.scope.latitude, 19);
    assert.equal(page.items[0].profileSnapshot.scope.buildVolumeZMm, 250);
    assert(!JSON.stringify(page).match(/private-fixture-image|passwordHash|"evidence":/));
    const evidencePath = '/admin/verifications/' + first.id + '/evidence';
    assert.equal((await call('GET', evidencePath, buyer)).status, 403);
    assert.equal((await call('GET', evidencePath, printer)).status, 403);
    const attachment = await call('GET', evidencePath, admin);
    assert.equal(attachment.status, 200);
    assert.match(attachment.headers.get('content-disposition'), /^attachment; filename="printer-evidence.png"$/);
    assert.equal(attachment.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(attachment.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(Buffer.from(await attachment.arrayBuffer()), png);
    await post('/printers/me/verification', printer, evidence(), 409);
    await post('/admin/verifications/' + first.id + '/review', buyer, { action: 'approve', reason: 'Fixture' }, 403);
    await review(first, 'reject', '', 400);
    await review(first, 'reject', 'Fixture missing serial identification');
    const requests = await get('/printers/me/verification', printer);
    assert.equal(requests[0].status, 'REJECTED');
    assert.match((await quote()).reason, /verif/i);
  });

  const second = await post('/printers/me/verification', printer, evidence());
  await check('Approval refuses changed specifications and concurrent decisions persist once', async () => {
    await patch('/printers/me', printer, { buildVolumeXMm: 221 });
    await review(second, 'approve', 'Fixture reviewed', 409);
    await patch('/printers/me', printer, { buildVolumeXMm: 220 });
    const decisions = await Promise.all([1, 2].map(() => call('POST', '/admin/verifications/' + second.id + '/review', admin, {
      action: 'approve', reason: 'Fixture equipment specifications verified',
    })));
    assert.deepEqual(decisions.map(response => response.status).sort(), [201, 409]);
    assert.equal((await get('/printers/me', printer)).isVerified, true);
    assert.equal((await get('/admin/printers', admin)).total, 1);
    const matches = await post('/manufacturing/match', buyer, settings);
    assert(matches.find(option => option.printerId === printer.user.id).eligible);
  });

  const original = await quote();
  const order = await orders(original);
  await simulate(order);
  const job = await assign(order);
  const secondOffer = await quote();
  const waiting = await orders(secondOffer);
  await simulate(waiting);
  const awaitingAcceptance = await quote();
  const storedOrder = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { payment: true, quote: true } });

  await check('Commission updates affect new quotes while original order amounts and allocations stay identical', async () => {
    assert.equal(original.calculation.totalPaise, 34990);
    await put('/manufacturing/policy', admin, { commissionBps: 10001, reason: 'Fixture invalid' }, 400);
    await put('/manufacturing/policy', admin, { commissionBps: 1500, reason: 'Fixture new commission' });
    const newer = await quote();
    assert(newer.calculation.totalPaise > original.calculation.totalPaise);
    const after = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { payment: true, quote: true } });
    assert.equal(after.quote.totalPaise, original.calculation.totalPaise);
    assert.deepEqual(after, storedOrder);
    report.databaseVerification.commission = { originalPaise: original.calculation.totalPaise, newPaise: newer.calculation.totalPaise };
  });

  await check('Suspension and reactivation close existing sessions including refresh and affect eligibility', async () => {
    const path = '/admin/users/' + printer.user.id + '/state';
    await patch(path, admin, { action: 'suspend', reason: 'Fixture temporary suspension' });
    await get('/printers/me/jobs', printer, 401);
    await post('/auth/refresh', null, { refreshToken: printer.refreshToken }, 401);
    await login(printer.user.email, 401);
    assert.match((await quote()).reason, /account is unavailable/i);
    await assign(waiting, 400);
    assert.equal((await get('/admin/users?state=SUSPENDED&role=PRINTER_OWNER', admin)).total, 1);
    await patch(path, admin, { action: 'reactivate', reason: 'Fixture issue resolved' });
    await get('/printers/me/jobs', printer, 401);
    await post('/auth/refresh', null, { refreshToken: printer.refreshToken }, 401);
    Object.assign(printer, await login(printer.user.email));
    assert.equal((await get('/printers/me/jobs', printer)).length, 1);
  });

  await check('Revoking approval blocks matching, checkout and assignments while the existing job continues', async () => {
    await post('/admin/printers/' + printer.user.id + '/revoke', admin, { reason: 'Fixture verification revoked' });
    const history = await get('/printers/me/verification', printer);
    assert.equal(history[0].status, 'REVOKED');
    assert.equal((await get('/admin/printers', admin)).total, 0);
    assert.match((await quote()).reason, /verif/i);
    await orders(awaitingAcceptance, 409);
    await assign(waiting, 400);
    for (const action of ['accept', 'start', 'complete']) await post(jobPath(job) + '/status', printer, { action });
    const active = await get(orderAdmin(order), admin);
    assert.equal(active.status, 'PRINT_COMPLETED');
    assert(active.printJob.completedAt);
    assert.equal(active.quote.lines.delivery, 6000);
    assert.equal(active.payment.status, 'SIMULATED_PAID');
    assert(!JSON.stringify(active).match(/latitude|longitude|shippingAddress|private street|stripe|passwordHash|snapshot/i));
  });

  await check('Failed inspections produce an auditable dispute decision without changing payment or the job', async () => {
    await post(jobPath(job) + '/inspection', printer, {
      result: 'FAILED', notes: 'Fixture gauge measurement', failureReason: 'Lamination defect',
    });
    const open = await get('/admin/orders/disputed?dispute=OPEN&search=' + order.id, admin);
    assert.equal(open.total, 1);
    assert.equal(open.items[0].printJob.failureReason, 'Lamination defect');
    const decisionPath = orderAdmin(order) + '/dispute-decision';
    const request = { decision: 'REFUND_RECOMMENDED', reason: 'Fixture failed inspection' };
    const oldPayment = await db.payment.findUniqueOrThrow({ where: { orderId: order.id } });
    await post(decisionPath, buyer, request, 403);
    await post(orderAdmin(waiting) + '/dispute-decision', admin, request, 400);
    await post(decisionPath, admin, request);
    await post(decisionPath, admin, request, 409);
    const detail = await get(orderAdmin(order), admin);
    assert.equal(detail.disputeResolution.decision, 'REFUND_RECOMMENDED');
    assert.equal(detail.printJob.qualityResult, 'FAILED');
    assert.equal(detail.status, 'DISPUTED');
    assert.deepEqual(await db.payment.findUniqueOrThrow({ where: { orderId: order.id } }), oldPayment);
    assert.equal((await get('/admin/orders/disputed?dispute=DECIDED', admin)).total, 1);
  });

  await check('Product moderation hides listings, prevents republishing and preserves model and order history', async () => {
    const modelPath = '/catalog/models/' + listing.id;
    const flagPath = '/admin/models/' + listing.id + '/flag';
    await patch(flagPath, designer, { action: 'flag', reason: 'Fixture' }, 403);
    await patch(flagPath, admin, { action: 'flag', reason: 'Fixture rights review' });
    await post(modelPath + '/publish', designer, {}, 409);
    const flagged = await get('/admin/models?status=FLAGGED', admin);
    assert.equal(flagged.items[0]._count.orders, 2);
    assert.equal((await get('/catalog/models')).some(model => model.id === listing.id), false);
    assert.equal((await get(orderAdmin(order), admin)).model.id, listing.id);
    await patch(flagPath, admin, { action: 'unflag', reason: 'Fixture rights review resolved' });
    assert.equal((await get('/catalog/models')).some(model => model.id === listing.id), true);
    const draft = await post('/catalog/models', designer, {
      key: 'fixtures/phase6-draft.glb', title: 'Fixture draft', description: 'Synthetic draft for moderation regression.',
      tags: [], category: 'Calibration', fileFormat: 'glb', originalFilename: 'draft.glb', priceBase: 25,
    });
    const draftPath = '/admin/models/' + draft.id + '/flag';
    await patch(draftPath, admin, { action: 'flag', reason: 'Fixture draft review' });
    const cleared = await patch(draftPath, admin, { action: 'unflag', reason: 'Fixture draft cleared' });
    assert.equal(cleared.status, 'DRAFT');
  });

  await check('Analytics and audit data come from PostgreSQL, with financial ledgers kept separate', async () => {
    await db.order.create({ data: {
      buyerId: buyer.user.id, modelId: listing.id, shippingAddress: address, status: 'DELIVERED',
      estimatedCost: '125.40', payment: { create: {
        amount: '125.40', status: 'PAID', platformFee: '10.40', designerPayout: '15.00', printerPayout: '100.00',
      } },
    } });
    const stats = await get('/admin/analytics', admin);
    assert.equal(stats.users, 4);
    assert.equal(stats.roles.PRINTER_OWNER, 1);
    assert.equal(stats.models.LIVE, 1);
    assert.equal(stats.orders.DELIVERED, 1);
    assert.equal(stats.failed, 1);
    assert.equal(stats.realPayments.count, 1);
    assert.equal(Number(stats.realPayments.amount), 125.4);
    assert.equal(Number(stats.realPayments.platformFee), 10.4);
    assert.equal(stats.simulatedPayments.count, 2);
    assert.equal(Number(stats.simulatedPayments.amount), 699.8);
    const audit = await get('/admin/audit?pageSize=1&action=COMMISSION_UPDATED&search=Phase', admin);
    assert.equal(audit.total, 2);
    assert.equal(audit.items[0].actor.id, admin.user.id);
    assert.equal(audit.items[0].reason, 'Fixture new commission');
    assert.equal(audit.items[0].details.after, 1500);
    assert(audit.items[0].createdAt);
    assert(!JSON.stringify(audit).match(/email|password|token|latitude|longitude/i));
    await assert.rejects(db.adminAuditLog.update({ where: { id: audit.items[0].id }, data: { reason: 'Attempt to rewrite' } }), /append-only/i);
    report.databaseVerification.fixture = { realPaymentPaise: 12540, simulatedPaymentPaise: 69980, historicalOrders: 3 };
  });

  if (browserSmoke) {
    await check('Website protects the Admin route and renders database-backed controls', () =>
      browserSmoke({ origin, admin, buyer, password, adminEmail: bootstrapEmail }));
  }
};
