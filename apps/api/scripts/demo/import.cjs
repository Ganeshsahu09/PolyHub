'use strict';

const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs, parseEnv } = require('node:util');

const api = path.resolve(__dirname, '../..');
const root = path.resolve(api,'../..');
const marker = path.join(api,'.polyhub-demo-enabled');
const envPath = path.join(api,'.env');
const localHosts = ['localhost','127.0.0.1','[::1]'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const demoKey = { startsWith:'phase7:' };

function configuration() {
  const { values:args, positionals } = parseArgs({ allowPositionals:true, options:{
    backup:{type:'string'}, assets:{type:'string'}, rehearsal:{type:'boolean'}, confirm:{type:'string'},
  } });
  assert.equal(positionals.length,1,'Choose import, verify or cleanup.');
  const [mode] = positionals;
  assert(['import','verify','cleanup'].includes(mode));
  assert(process.env.NODE_ENV !== 'production','Demo commands are disabled in production');
  if (mode === 'cleanup') assert.equal(args.confirm,'phase7','Cleanup requires --confirm phase7');
  assert(args.backup,'Provide the verified Phase 7 backup directory with --backup.');
  const backup = fs.realpathSync(args.backup);
  const parent = fs.realpathSync(path.resolve(root,'../PolyHub-backups'));
  assert(path.dirname(backup).toLowerCase() === parent.toLowerCase() && path.basename(backup).startsWith('phase-7-'));
  const proof = JSON.parse(fs.readFileSync(path.join(backup,'database-verification.json'),'utf8'));
  assert.match(proof.name,/^polyhub_phase7_restore_[a-f0-9]{12}$/);
  assert.equal(proof.digest,sha(fs.readFileSync(path.join(backup,'polyhub-before-phase-7.dump'))));
  const config = parseEnv(fs.readFileSync(envPath,'utf8'));
  assert(config.NODE_ENV !== 'production','The configured PolyHub environment is production');
  const database = new URL(config.DATABASE_URL);
  const endpoint = new URL(config.AWS_ENDPOINT);
  assert(localHosts.includes(database.hostname) && localHosts.includes(endpoint.hostname),'Expected loopback services');
  assert.equal(database.pathname,'/polyhub');
  assert.equal(config.AWS_S3_BUCKET,'polyhub-models');
  const bucket = args.rehearsal ? 'polyhub-phase7-rehearsal-' + proof.name.split('_').at(-1) : config.AWS_S3_BUCKET;
  if (args.rehearsal) database.pathname = '/' + proof.name;
  const credentials = path.join(backup,'private',args.rehearsal ? 'rehearsal-accounts.json':'demo-accounts.json');
  assert(fs.statSync(path.dirname(credentials)).isDirectory(),'Create the restricted credential directory first.');
  return { args, mode, backup, config, database, endpoint, bucket, credentials,
    assets:fs.realpathSync(args.assets ?? path.join(backup,'assets')) };
}

async function main() {
  const settings = configuration();
  const { mode, args, config, database, bucket, endpoint, assets, credentials } = settings;
  // Separate process environment. The running application and its secrets
  // are untouched. Demo activation on the live local API is a marker only.
  Object.assign(process.env, {
    NODE_ENV:'development', POLYHUB_DEMO_IMPORT:'true', DATABASE_URL:database.toString(),
    AWS_S3_BUCKET:bucket, AWS_ENDPOINT:endpoint.toString(), AWS_REGION:config.AWS_REGION || 'us-east-1',
    AWS_ACCESS_KEY_ID:config.AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY:config.AWS_SECRET_ACCESS_KEY,
    JWT_SECRET:randomBytes(48).toString('hex'), POLYHUB_TEST_PAYMENTS:'false',
    RESEND_API_KEY:'', RAZORPAY_KEY_ID:'', RAZORPAY_KEY_SECRET:'', RAZORPAY_WEBHOOK_SECRET:'',
  });

  require('ts-node').register({ project:path.join(api,'tsconfig.json'),transpileOnly:true });
  const { NestFactory } = require('@nestjs/core');
  const { AppModule } = require('../../src/app.module.ts');
  const { AuthService } = require('../../src/auth/auth.service.ts');
  const { CatalogService } = require('../../src/catalog/catalog.service.ts');
  const { StorageService } = require('../../src/storage/storage.service.ts');
  const { AdminService } = require('../../src/admin/admin.service.ts');
  const { PrintersService } = require('../../src/printers/printers.service.ts');
  const { PrinterVerificationService } = require('../../src/printers/printer-verification.service.ts');
  const { OrdersService } = require('../../src/orders/orders.service.ts');
  const { TestPaymentsController } = require('../../src/payments/test-payments.controller.ts');
  const { ManufacturingService } = require('../../src/manufacturing/manufacturing.service.ts');
  const { PrismaService } = require('../../src/prisma/prisma.service.ts');
  const { seed, OBJECTS } = require('./seed.cjs');
  const { removeDataset } = require('./cleanup.cjs');
  const {
    S3Client, HeadBucketCommand, CreateBucketCommand, DeleteBucketCommand,
    GetObjectCommand, ListObjectsV2Command, DeleteObjectsCommand,
  } = require('@aws-sdk/client-s3');

  const client = new S3Client({
    endpoint:endpoint.toString(),region:process.env.AWS_REGION,forcePathStyle:true,maxAttempts:2,
    credentials:{accessKeyId:config.AWS_ACCESS_KEY_ID,secretAccessKey:config.AWS_SECRET_ACCESS_KEY},
  });
  const app = await NestFactory.createApplicationContext(AppModule,{logger:false,abortOnError:false});
  const db = app.get(PrismaService);
  const manifest = JSON.parse(fs.readFileSync(path.join(assets,'manifest.json'),'utf8'));
  const bucketExists = async () => {
    try { await client.send(new HeadBucketCommand({Bucket:bucket})); return true; }
    catch (error) {
      if (error.$metadata?.httpStatusCode === 404) return false;
      throw error;
    }
  };
  const objectHash = async (Key) => {
    try {
      const object = await client.send(new GetObjectCommand({Bucket:bucket,Key}));
      return sha(await object.Body.transformToByteArray());
    } catch (error) {
      if (error.$metadata?.httpStatusCode === 404) return null;
      throw error;
    }
  };
  const allowedKeys = new Set(manifest.models.flatMap(model=>Object.entries(model.files).map(([ext,file]) =>
    OBJECTS+model.slug+'-'+file.sha256.slice(0,16)+'.'+ext)));
  try {
    const [identity] = await db.$queryRaw`SELECT current_database() AS name`;
    assert.equal(identity.name,args.rehearsal ? path.basename(database.pathname) : 'polyhub');
    const ctx = {
      db, manifest, assets, credentials,
      auth:app.get(AuthService), catalog:app.get(CatalogService), storage:app.get(StorageService), admin:app.get(AdminService),
      printing:app.get(PrintersService), verification:app.get(PrinterVerificationService), orders:app.get(OrdersService),
      manufacturing:app.get(ManufacturingService), payment:app.get(TestPaymentsController),
      async putOrVerify(key, bytes, mime, sign) {
        assert(allowedKeys.has(key));
        const before = await objectHash(key);
        if (before != null) { assert.equal(before,sha(bytes),'Storage object conflict'); return; }
        const url = await sign();
        assert.equal(new URL(url).origin,endpoint.origin);
        const response = await fetch(url,{method:'PUT',headers:{
          'Content-Type':mime,'Content-Length':String(bytes.length),
        },body:bytes,signal:AbortSignal.timeout(15000)});
        assert(response.ok,'Presigned RustFS upload failed with status '+response.status);
        assert.equal(await objectHash(key),sha(bytes));
      },
    };

    const guard = async (operation) => db.$transaction(async tx => {
      const [lock] = await tx.$queryRaw`SELECT pg_try_advisory_xact_lock(5072026,7) AS acquired`;
      assert(lock.acquired,'Another demonstration operation is already running');
      return operation();
    },{timeout:600000,maxWait:5000});
    if (mode === 'import') {
      await guard(async () => {
        if (!await bucketExists()) {
          assert(args.rehearsal,'The configured live model bucket is missing');
          await client.send(new CreateBucketCommand({Bucket:bucket}));
        }
        const result = await seed(ctx);
        const report = await verify(ctx,objectHash);
        if (!args.rehearsal) fs.writeFileSync(marker,'phase7\n',{mode:0o600});
        console.log(JSON.stringify({...report,...result},null,2));
      });
    } else if (mode === 'verify') {
      console.log(JSON.stringify(await verify(ctx,objectHash),null,2));
    } else {
      await guard(async () => {
        let objects = [];
        if (await bucketExists()) {
          const list = await client.send(new ListObjectsV2Command({Bucket:bucket,Prefix:OBJECTS}));
          assert(!list.IsTruncated);
          objects = (list.Contents ?? []).map(item=>({Key:item.Key}));
          assert(objects.every(item=>allowedKeys.has(item.Key)),'Unrecognized object in demo storage scope');
        }
        const referenced = await db.model3D.count({where:{ demoKey:null, OR:[
          {fileKey:{in:objects.map(item=>item.Key)}},{thumbnailKey:{in:objects.map(item=>item.Key)}},
        ]}});
        assert.equal(referenced,0,'Non-demo model references a demonstration object');
        const summary = await removeDataset(db);
        if (objects.length) {
          const result = await client.send(new DeleteObjectsCommand({Bucket:bucket,Delete:{Objects:objects}}));
          assert.equal(result.Errors?.length ?? 0,0);
          assert.equal((await client.send(new ListObjectsV2Command({Bucket:bucket,Prefix:OBJECTS}))).KeyCount,0);
        }
        if (args.rehearsal && await bucketExists()) await client.send(new DeleteBucketCommand({Bucket:bucket}));
        if (!args.rehearsal) fs.rmSync(marker,{force:true});
        console.log(JSON.stringify({...summary,storageObjects:objects.length}));
      });
    }
  } finally {
    await app.close();
    client.destroy();
  }
}

async function verify(ctx, objectHash) {
  const { db, catalog, manifest, orders, printing, admin, auth, credentials } = ctx;
  const people = await db.user.findMany({where:{demoKey},select:{id:true,demoKey:true,roles:{select:{role:true}}}});
  const allowed = people.filter(person=>person.roles.length);
  assert.equal(people.length,21);
  assert.equal(allowed.length,20);
  const roles = role => allowed.filter(person=>person.roles.some(value=>value.role===role));
  assert.deepEqual(['BUYER','DESIGNER','PRINTER_OWNER'].map(role=>roles(role).length),[10,5,5]);
  const live = await catalog.listLive();
  const models = live.filter(model=>model.demoKey?.startsWith('phase7:'));
  assert.equal(models.length,28);
  for (const manifestEntry of manifest.models) {
    const model = models.find(item=>item.demoKey==='phase7:model:'+manifestEntry.slug);
    assert(model);
    const view = await catalog.getViewUrl(model.id);
    const thumbnail = await catalog.getThumbnailUrl(model.id);
    assert(view.url && thumbnail.url);
    assert.equal(await objectHash(model.fileKey),manifestEntry.files.stl.sha256);
    assert.equal(await objectHash(model.thumbnailKey),manifestEntry.files.png.sha256);
    for (const axis of ['boundingBoxX','boundingBoxY','boundingBoxZ']) {
      assert(Math.abs(model[axis]-manifestEntry.geometry[axis]) < .001, 'Stored geometry dimensions differ');
    }
  }
  const list = await db.order.findMany({where:{demoKey},include:{payment:true,quote:true,printJob:{include:{shipment:true}}}});
  assert.equal(list.length,28);
  const states = {};
  for (const order of list) {
    assert(order.isDemo && order.quote);
    states[order.status] = (states[order.status] ?? 0) + 1;
    if (order.payment) {
      assert.equal(order.payment.status,'SIMULATED_PAID');
      assert(order.payment.amount.mul(100).eq(order.quote.totalPaise));
      assert(['designerPayout','platformFee','printerPayout'].every(field=>order.payment[field].eq(0)));
    }
    if (['SHIPPED','DELIVERED'].includes(order.status)) assert(order.printJob.shipment?.trackingNumber.startsWith('PH-DEMO-'));
  }
  assert.equal(Object.keys(states).length,10);
  for (const user of roles('BUYER')) assert((await orders.listForBuyer(user.id)).some(order=>order.isDemo));
  for (const user of roles('DESIGNER')) assert((await catalog.listSales(user.id)).some(order=>order.isDemo));
  const requestStates = {};
  for (const user of roles('PRINTER_OWNER')) {
    const verified = await printing.getMyProfile(user.id);
    if (verified.isVerified) assert((await printing.listMyJobs(user.id)).length > 0);
    const requests = await db.printerVerificationRequest.findMany({where:{printerId:user.id}});
    for (const request of requests) requestStates[request.status]=(requestStates[request.status] ?? 0)+1;
  }
  assert.deepEqual(Object.keys(requestStates).sort(),['APPROVED','PENDING','REJECTED','REVOKED']);
  const qualityFailures = list.filter(order=>order.printJob?.qualityResult==='FAILED').length;
  assert.equal(qualityFailures,1);
  assert.equal(await db.review.count({where:{order:{isDemo:true}}}),0);
  const stats = await admin.analytics();
  assert(stats.models.LIVE >= 28 && stats.jobs >= list.filter(order=>order.printJob).length);
  const demoPaymentCount = list.filter(order=>order.payment).length;
  assert(stats.simulatedPayments.count >= demoPaymentCount);
  const login = JSON.parse(fs.readFileSync(credentials,'utf8'))[0];
  assert.equal((await auth.login({email:login.email,password:login.password})).user.isDemo,true);
  const production = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV='production';
    await assert.rejects(auth.login({email:login.email,password:login.password}),/Invalid credentials/);
    assert(!(await catalog.listLive()).some(model=>model.demoKey));
  } finally { process.env.NODE_ENV=production; }
  return { accounts:{buyers:10,designers:5,printerOwners:5}, published:models.length, storageObjects:models.length*2,
    orders:states, simulatedPayments:demoPaymentCount, simulatedTotalInr:list.filter(order=>order.payment)
      .reduce((sum,order)=>sum+order.payment.amount.mul(100).toNumber(),0)/100,
    quotes:list.length, verification:requestStates, demoReviews:0, measurements:await db.manufacturingMeasurement.count({
      where:{model:{demoKey},source:'GEOMETRY_ESTIMATE'},
    }), commissionBps:(await ctx.manufacturing.policy()).commissionBps };
}

main().catch(error=>{
  const detail = String(error.message ?? error).replace(/postgres(?:ql)?:\/\/[^\s'"]+/g,'[database URL]')
    .replace(/https?:\/\/[^\s'"]+\?[^\s'"]+/g,'[signed URL]').slice(0,450);
  console.error(error.name + ': ' + detail);
  if (typeof error.getResponse === 'function') console.error(JSON.stringify(error.getResponse()).slice(0,450));
  process.exitCode=1;
});
