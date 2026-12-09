'use strict';

const assert = require('node:assert/strict');

function demoWhere(field = 'demoKey') {
  return { [field]: { startsWith:'phase7:' } };
}

async function removeDataset(db) {
  return db.$transaction(async tx => {
    // The immutable history triggers accept this transaction-local setting
    // only for demo records. They still reject updates and commercial deletes.
    await tx.$queryRaw`SELECT set_config('polyhub.demo_cleanup','phase7',true)`;
    const [people, products, orders] = await Promise.all([
      tx.user.findMany({ where:demoWhere(), select:{id:true, roles:{select:{role:true}}} }),
      tx.model3D.findMany({ where:demoWhere(), select:{id:true, fileKey:true, thumbnailKey:true} }),
      tx.order.findMany({ where:{ ...demoWhere(), isDemo:true }, select:{id:true} }),
    ]);
    assert(people.every(user => user.roles.every(role => role.role !== 'ADMIN')));
    const users = people.map(user=>user.id);
    const models = products.map(model=>model.id);
    const orderIds = orders.map(order=>order.id);
    const owned = { in:orderIds };
    const quoteScope = { buyerId:{in:users}, printerId:{in:users}, modelId:{in:models} };
    const overlap = await Promise.all([
      tx.order.count({ where:{ id:{notIn:orderIds}, OR:[{buyerId:{in:users}},{modelId:{in:models}},{printJob:{printerId:{in:users}}}] } }),
      tx.payment.count({ where:{ orderId:owned, status:{not:'SIMULATED_PAID'} } }),
      tx.manufacturingQuote.count({ where:{
        OR:[{buyerId:{in:users}},{printerId:{in:users}},{modelId:{in:models}}],
        NOT:quoteScope,
      } }),
      tx.follow.count({ where:{ OR:[
        {followerId:{in:users}, followingId:{notIn:users}}, {followerId:{notIn:users}, followingId:{in:users}},
      ] } }),
      tx.star.count({ where:{ OR:[
        {userId:{in:users}, modelId:{notIn:models}}, {userId:{notIn:users}, modelId:{in:models}},
      ] } }),
      tx.licenseGrant.count({ where:{ OR:[
        {requesterId:{in:users}, modelId:{notIn:models}}, {requesterId:{notIn:users}, modelId:{in:models}},
      ] } }),
      tx.activity.count({ where:{ OR:[
        {actorId:{in:users}, modelId:{notIn:models}}, {actorId:{notIn:users}, modelId:{in:models}},
      ] } }),
      tx.manufacturingMeasurement.count({ where:{ OR:[
        {printerId:{in:users}, modelId:{notIn:models}}, {printerId:{notIn:users}, modelId:{in:models}},
      ] } }),
      tx.scaledManufacturingMeasurement.count({ where:{ OR:[
        {printerId:{in:users}, modelId:{notIn:models}}, {printerId:{notIn:users}, modelId:{in:models}},
      ] } }),
      tx.modelInteraction.count({ where:{ OR:[{userId:{in:users}}, {modelId:{in:models}}] } }),
      tx.review.count({ where:{ OR:[{orderId:owned}, {reviewerId:{in:users}}, {modelId:{in:models}}] } }),
    ]);
    assert(overlap.every(count=>count === 0), 'Cleanup refused because the demo cohort has additional or commercial activity.');
    const expectedKey = /^demo\/phase7\/[a-z0-9-]+-[a-f0-9]{16}\.(stl|png)$/;
    assert(products.every(model => expectedKey.test(model.fileKey) && expectedKey.test(model.thumbnailKey ?? '')));
    const keys = products.flatMap(model => [model.fileKey,model.thumbnailKey]);
    assert.equal(await tx.model3D.count({ where:{ id:{notIn:models}, OR:[{fileKey:{in:keys}},{thumbnailKey:{in:keys}}] } }),0);
    const jobs = await tx.printJob.findMany({where:{orderId:owned}, select:{id:true}});
    const jobIds = jobs.map(job=>job.id);
    const initializedPolicy = await tx.adminAuditLog.findFirst({ where:{
      actorId:{in:users}, action:'COMMISSION_UPDATED', reason:'Phase 7 initialized the missing default INR quote policy.',
    } });
    if (initializedPolicy) {
      const policy = await tx.manufacturingQuotePolicy.findUnique({where:{id:1}});
      const usedElsewhere = await tx.manufacturingQuote.count({where:{NOT:quoteScope}});
      if (policy?.commissionBps === 1200 && policy.updatedAt <= initializedPolicy.createdAt && !usedElsewhere) {
        await tx.manufacturingQuotePolicy.delete({where:{id:1}});
      }
    }
    await tx.shipment.deleteMany({where:{printJobId:{in:jobIds}}});
    await tx.printJobOutcome.deleteMany({where:{printJobId:{in:jobIds}}});
    await tx.printJob.deleteMany({where:{orderId:owned}});
    await tx.declinedPrintAssignment.deleteMany({where:{orderId:owned}});
    await tx.payment.deleteMany({where:{orderId:owned}});
    await tx.orderDisputeResolution.deleteMany({where:{orderId:owned}});
    await tx.orderQuoteRevision.deleteMany({where:{orderId:owned}});
    await tx.order.updateMany({where:{id:owned},data:{quoteId:null,fulfillmentQuoteId:null}});
    await tx.manufacturingQuote.deleteMany({where:quoteScope});
    await tx.order.deleteMany({where:{id:owned}});
    await tx.printerVerificationRequest.deleteMany({where:{printerId:{in:users}}});
    await tx.adminAuditLog.deleteMany({where:{actorId:{in:users}}});
    await tx.model3D.deleteMany({where:{id:{in:models}}});
    await tx.user.deleteMany({where:{id:{in:users}}});
    return { users:users.length, models:models.length, orders:orderIds.length };
  }, { isolationLevel:'Serializable',timeout:30000 });
}

module.exports = { removeDataset };
