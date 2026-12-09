'use strict';

const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { ValidationPipe } = require('@nestjs/common');
const { RegisterDto } = require('../../src/auth/dto/register.dto.ts');
const { RequestUploadUrlDto } = require('../../src/catalog/dto/request-upload-url.dto.ts');
const { CreateModelDto } = require('../../src/catalog/dto/create-model.dto.ts');
const {
  QuoteRequestDto, MatchRequestDto, AcceptQuoteDto, ManufacturingRateDto, ManufacturingMeasurementDto, DesignerRoyaltyDto,
} = require('../../src/manufacturing/manufacturing.dto.ts');
const { UpdatePrinterProfileDto } = require('../../src/printers/dto/update-printer-profile.dto.ts');
const { UpdateJobStatusDto } = require('../../src/printers/dto/update-job-status.dto.ts');
const { DispatchJobDto, RecordInspectionDto } = require('../../src/printers/dto/fulfillment.dto.ts');
const { calculateManufacturingCost } = require('../../src/manufacturing/manufacturing-cost.ts');
const { accounts, printers, buyers, targets } = require('./profiles.cjs');

const PREFIX = 'phase7:';
const OBJECTS = 'demo/phase7/';
const LOCAL = '127.0.0.1';
const modelLicense = 'CC0 1.0 Universal';
const method = 'PolyHub geometry estimate v1, unverified';
const paisePerKg = { PLA: 95000, PETG: 110000, ABS: 105000, TPU: 205000 };
const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
const dto = (type, data) => pipe.transform(data, { type: 'body', metatype: type });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function credentials(filename) {
  if (!fs.existsSync(filename)) {
    const people = accounts().map(entry => ({ ...entry, password: randomBytes(23).toString('base64url') }));
    fs.writeFileSync(filename, JSON.stringify(people, null, 2)+'\n', { flag: 'wx', mode: 0o600 });
  }
  const people = JSON.parse(fs.readFileSync(filename,'utf8'));
  assert.equal(people.length, 20);
  for (const [index, person] of people.entries()) {
    const expected = accounts()[index];
    assert.equal(person.email, expected.email);
    assert.equal(person.key, expected.key);
    assert.match(person.password, /^[a-zA-Z0-9_-]{24,70}$/);
  }
  return people;
}

async function ensureAccounts(context) {
  const people = credentials(context.credentials);
  const { db, auth } = context;
  const result = {};
  for (const account of people) {
    const demoKey = PREFIX + account.key;
    let stored = await db.user.findUnique({ where: { demoKey }, select: { id: true, email: true, roles: true } });
    if (!stored) {
      const emailMatch = await db.user.findFirst({ where: { email: { equals: account.email, mode: 'insensitive' } }, select: { id: true } });
      assert(!emailMatch, 'A non-demo account already uses a reserved demo address');
      const validated = await dto(RegisterDto, {
        email: account.email, password: account.password, name: account.name + ' (Demo)', roles: [account.role],
      });
      await auth.register(validated, demoKey);
      stored = await db.user.findUniqueOrThrow({ where: { demoKey }, select: { id: true, email: true, roles: true } });
    }
    assert.equal(stored.email, account.email);
    assert.deepEqual(stored.roles.map(row => row.role), [account.role]);
    result[account.key] = stored.id;
  }

  const actor = await db.user.upsert({
    where: { demoKey: PREFIX + 'system' }, update: {},
    create: { demoKey: PREFIX + 'system', name: 'PolyHub demonstration import',
      email: 'system@polyhub-demo.test', passwordHash: randomBytes(48).toString('hex') },
    select: { id: true },
  });
  return { result, actor: actor.id };
}

async function ensureModels(context, people) {
  const { db, catalog, storage, assets, manifest, putOrVerify } = context;
  assert.equal(manifest.models.length, 28);
  const models = [];
  for (const [index, model] of manifest.models.entries()) {
    assert.match(model.slug, /^[a-z0-9-]+$/);
    assert.equal(model.license, 'CC0-1.0');
    const owner = people['designer-0' + (1 + index % 5)];
    const key = PREFIX + 'model:' + model.slug;
    const keys = {};
    for (const [format, file] of Object.entries(model.files)) {
      assert(['stl','png'].includes(format));
      assert.equal(file.name, model.slug + '.' + format);
      const bytes = fs.readFileSync(path.join(assets, file.name));
      assert.equal(sha(bytes), file.sha256);
      assert.equal(bytes.length, file.bytes);
      const object = OBJECTS + model.slug + '-' + file.sha256.slice(0, 16) + '.' + format;
      const type = format === 'stl' ? 'application/octet-stream' : 'image/png';
      await putOrVerify(object, bytes, type, async () => {
        if (format === 'png') return storage.getPresignedUploadUrl(object, type, bytes.length);
        const validated = await dto(RequestUploadUrlDto, { filename: file.name, contentType: type, fileSize: bytes.length });
        return (await catalog.getUploadUrl(validated, object)).uploadUrl;
      });
      keys[format] = object;
    }
    let row = await db.model3D.findUnique({ where: { demoKey: key } });
    if (!row) {
      const validated = await dto(CreateModelDto, {
        title: model.title,
        description: model.description + ' Original model by ' + model.creator + '. ' + modelLicense
          + '. Geometry estimates are unverified, and all demonstration orders are simulated.',
        tags: ['demonstration', model.category, 'CC0-1.0'], category: model.category, fileFormat: 'stl',
        originalFilename: model.files.stl.name, priceBase: model.royaltyPaise / 100, licenseType: 'COMMERCIAL_USE',
      });
      row = await catalog.createModel(owner, keys.stl, validated, {
        demoKey: key, thumbnailKey: keys.png, ...model.geometry,
      });
    }
    assert.equal(row.designerId, owner);
    assert.equal(row.fileKey, keys.stl);
    assert.equal(row.thumbnailKey, keys.png);
    if (row.designerRoyaltyPaise == null) {
      await context.manufacturing.saveRoyalty(owner, row.id, await dto(DesignerRoyaltyDto, { royaltyPaisePerUnit: model.royaltyPaise }));
    }
    if (row.status === 'DRAFT') await catalog.publish(row.id, owner);
    models.push({ ...model, id: row.id });
  }
  return models;
}

async function ensurePrinters(context, people, actor, models) {
  const { db, printing, verification, manufacturing } = context;
  for (const [index, profile] of printers.entries()) {
    const id = people['printer-0' + (index+1)];
    const current = await printing.getMyProfile(id);
    if (!current.printerModel) {
      const [buildVolumeXMm, buildVolumeYMm, buildVolumeZMm] = profile.dimensions;
      await printing.updateMyProfile(id, await dto(UpdatePrinterProfileDto, {
        printerModel: profile.model, buildVolumeXMm, buildVolumeYMm, buildVolumeZMm,
        materialsSupported: profile.materials, latitude: profile.latitude, longitude: profile.longitude,
        serviceRadiusKm: profile.radius, avgTurnaroundDays: profile.days, maxActiveJobs: profile.capacity,
      }));
    }
    for (const [step, decision] of profile.decisions.entries()) {
      const note = 'DEMONSTRATION ONLY. ' + profile.area + ' sample point. FDM ' + profile.model
        + ' manufacturer specifications ' + profile.specs + ' | Scenario ' + (step+1);
      let request = await db.printerVerificationRequest.findFirst({ where: { printerId:id, note } });
      if (!request) {
        const evidence = createSpecEvidence(profile);
        request = await verification.submit(id, note, evidence);
      }
      if (decision === 'pending') continue;
      if (request.status === 'PENDING') {
        request = await verification.review(actor, request.id, decision === 'reject' ? 'reject' : 'approve',
          decision === 'reject' ? 'Demo review: equipment documentation missing serial proof.'
            : 'Demo review of published specifications only. No real business or equipment was verified.');
      }
      if (decision === 'revoke' && request.status === 'APPROVED') {
        await verification.revoke(actor, id, 'Demo scenario: sample printer withdrawn from the match pool.');
      }
    }
    for (const material of profile.materials) {
      const rateKey = { printerId:id, material };
      if (!await db.printerManufacturingRate.findUnique({ where: { printerId_material: rateKey } })) {
        await manufacturing.saveRate(id, await dto(ManufacturingRateDto, {
          material, materialPaisePerKg: paisePerKg[material]+index*1000,
          electricityPaisePerKwh: 1020, powerWatts: profile.watts, machinePaisePerHour: profile.machine,
          labourPaisePerHour: profile.labour, wasteBps: material === 'ABS' ? 700 : 450, deliveryPaise: profile.delivery,
        }));
      }
      for (const model of (index < 3 ? models : [])) {
        const settings = { modelId:model.id, material, infillPercent:manifestInfill(context), layerMicrons:context.manifest.layerMicrons };
        const key = { printerId:id, ...settings };
        if (await db.manufacturingMeasurement.findUnique({ where: { printerId_modelId_material_infillPercent_layerMicrons:key } })) continue;
        const density = context.manifest.densityGramsPerCm3[material];
        const factor = material === 'TPU' ? 1.55 : material === 'ABS' ? 1.15 : material === 'PETG' ? 1.10 : 1;
        const { partMm3, supportMm3, printSeconds, labourSeconds } = model.estimate;
        await manufacturing.saveMeasurement(id, await dto(ManufacturingMeasurementDto, {
          ...settings, partMg: Math.round(partMm3*density), supportMg: Math.round(supportMm3*density),
          printSeconds: Math.round(printSeconds*factor), labourSeconds, source:'GEOMETRY_ESTIMATE',
          xMicrons: Math.round(model.geometry.boundingBoxX*1000), yMicrons: Math.round(model.geometry.boundingBoxY*1000),
          zMicrons: Math.round(model.geometry.boundingBoxZ*1000),
          reference: method + ' | mesh sha256 ' + model.files.stl.sha256 + ' | estimated supports',
        }));
      }
    }
  }
}

const manifestInfill = context => context.manifest.infillPercent;

function createSpecEvidence(profile) {
  const strings = ['PolyHub demonstration equipment record', 'No business or serial-number verification',
    'Sample location: ' + profile.area, 'Manufacturer model: ' + profile.model,
    'FDM build volume: ' + profile.dimensions.join(' x ') + ' mm', 'Sample materials: ' + profile.materials.join(', '),
    'Manufacturer reference:', profile.specs.slice(0, 71), profile.specs.slice(71, 142), profile.specs.slice(142)];
  const escape = value => value.replace(/[()\\]/g, '\\$&');
  const stream = 'BT /F1 11 Tf 40 752 Td ' + strings.map(line => '(' + escape(line) + ') Tj 0 -17 Td').join(' ') + ' ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + '\nendstream'];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += (i+1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  const start = Buffer.byteLength(pdf);
  pdf += 'xref\n0 6\n0000000000 65535 f \n' + offsets.slice(1).map(offset =>
    String(offset).padStart(10,'0') + ' 00000 n \n').join('') +
    'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n' + start + '\n%%EOF\n';
  return { buffer: Buffer.from(pdf), mimetype:'application/pdf' };
}

async function ensureOrders(context, people, actor, models) {
  const { db, orders, manufacturing, printing, admin, payment } = context;
  const progression = ['PENDING','MATCHED','PRINTING','PRINT_COMPLETED','QUALITY_PASSED','PACKAGED','SHIPPED','DELIVERED'];
  const sample = [];
  for (const [index, model] of models.entries()) {
    const [,,postalCode,latitude,longitude] = buyers[index % buyers.length];
    const buyer = people['buyer-' + String(index % buyers.length + 1).padStart(2,'0')];
    let printer = people['printer-0' + (1 + index % 3)];
    let material = index % 3 ? 'PLA' : 'PETG';
    if (index % 9 === 4) { printer = people['printer-01']; material = 'ABS'; }
    if (index % 9 === 5) { printer = people['printer-02']; material = 'TPU'; }
    const target = targets[index];
    const orderKey = PREFIX + 'order-' + String(index + 1).padStart(2,'0');
    let order = await db.order.findUnique({ where: { demoKey: orderKey }, include: { printJob:true, payment:true, quote:true } });
    if (!order) {
      const settings = { modelId:model.id, material, printerId:printer, quantity:1+index%3, infillPercent:manifestInfill(context),
        layerMicrons:context.manifest.layerMicrons, scalePercent:100, deliveryLatitude:latitude, deliveryLongitude:longitude };
      const valid = await dto(QuoteRequestDto, settings);
      const match = await manufacturing.compare(await dto(MatchRequestDto, {
        modelId:model.id, material, quantity:settings.quantity, infillPercent:settings.infillPercent,
        layerMicrons:settings.layerMicrons, scalePercent:100, deliveryLatitude:latitude, deliveryLongitude:longitude, sort:'price',
      }), buyer);
      assert(match.some(option => option.printerId === printer && option.eligible), 'Compatible demo match unavailable for ' + model.slug);
      const offer = await manufacturing.issueQuote(buyer, valid);
      assert.equal(offer.status,'QUOTED', offer.reason ?? 'Quote unavailable');
      const accepted = await orders.create(buyer, await dto(AcceptQuoteDto, {
        ...settings, quoteId:offer.id,
        shippingAddress: { line1:'DEMO ONLY — sample delivery to ' + buyers[index % buyers.length][1],
          city:'Mumbai region', state:'Maharashtra', postalCode, country:'India' },
      }), orderKey);
      order = await db.order.findUniqueOrThrow({ where:{id:accepted.id},include:{printJob:true,payment:true,quote:true} });
    }
    assert.equal(order.buyerId,buyer);
    assert.equal(order.modelId,model.id);
    assert(order.isDemo && order.quote && order.quote.printerId === printer);
    const snapshot = order.quote.snapshot;
    assert.equal(calculateManufacturingCost(snapshot.rates,snapshot.measurement,order.quantity,
      snapshot.designerRoyaltyPaisePerUnit,snapshot.commissionBps).totalPaise,order.quote.totalPaise);
    sample.push(order.quote.totalPaise);

    if (target === 'CANCELLED') {
      if (order.status === 'PENDING' && !order.payment) await orders.cancel(order.id,buyer);
      continue;
    }
    if (order.status === target || ['CANCELLED','DISPUTED','DELIVERED'].includes(order.status)) continue;
    const goal = target === 'DISPUTED' ? (index === 9 ? 3 : 2) : progression.indexOf(target);
    const stage = progression.indexOf(order.status);
    if (stage >= goal) {
      if (target !== 'DISPUTED' || stage !== goal) continue;
    }
    if (!order.payment) await payment.simulate({ user:{userId:buyer},socket:{remoteAddress:LOCAL} }, { orderId:order.id, method:'UPI' });
    const job = order.printJob ?? await orders.assignPrinter(order.id,buyer,printer,LOCAL);
    const act = async (action, failureReason) => printing.updateJobStatus(job.id,printer,
      await dto(UpdateJobStatusDto, { action, ...(failureReason && { failureReason }) }),LOCAL);
    if (goal >= 2 && !job.acceptedAt) await act('accept');
    if (goal >= 2 && stage < 2) await act('start');
    if (goal >= 3 && stage < 3) await act('complete');
    if (target === 'DISPUTED') {
      if (index === 9) {
        await printing.recordInspection(job.id,printer,await dto(RecordInspectionDto, {
          result:'FAILED', notes:'Demonstration quality check', failureReason:'Demo inspection: layer separation near the fastener opening.',
        }),LOCAL);
        await admin.decideDispute(actor,order.id,{ decision:'REPRINT_RECOMMENDED',reason:'Demo scenario: improve layer adhesion before reprinting.' });
      } else {
        await act('fail','Demo manufacturing failure: nozzle blockage during the first layers.');
      }
      continue;
    }
    if (goal >= 4 && stage < 4) {
      await printing.recordInspection(job.id,printer,await dto(RecordInspectionDto, { result:'PASSED',notes:'Demonstration inspection passed.' }),LOCAL);
    }
    if (goal >= 5 && stage < 5) await act('pack');
    if (goal >= 6 && stage < 6) {
      await printing.dispatch(job.id,printer,await dto(DispatchJobDto, {
        courierName:'Demo Courier (simulated)', trackingNumber:'PH-DEMO-' + String(index+1).padStart(4,'0'),
      }),LOCAL);
    }
    if (goal >= 7 && stage < 7) await orders.confirmDelivery(order.id,buyer,LOCAL);
  }
  return { minimumPaise:Math.min(...sample), maximumPaise:Math.max(...sample) };
}

async function seed(context) {
  const { result, actor } = await ensureAccounts(context);
  const policy = await context.manufacturing.policy();
  if (!policy) await context.manufacturing.savePolicy(actor,{commissionBps:1200,reason:'Phase 7 initialized the missing default INR quote policy.'});
  const models = await ensureModels(context, result);
  await ensurePrinters(context,result,actor,models);
  return ensureOrders(context,result,actor,models);
}

module.exports = { seed, PREFIX, OBJECTS };
